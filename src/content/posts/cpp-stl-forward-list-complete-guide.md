---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:58:30Z
title: "C++ STL std::forward_list 完全教程：极致轻量单链表、before_begin 与 *_after 体系、开区间陷阱与拉链哈希实战"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 链表
  - 现代 C++
  - 内存管理
series:
  name: C++
  group: STL 序列容器
  groupOrder: 3
  order: 5
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，彻底讲透 STL 唯一刻意不提供 size() 的极致轻量单链表 std::forward_list：从与手写 C 单链表等齐的 8 字节头指针模型切入，系统梳理 before_begin() 与 insert_after / emplace_after / erase_after / splice_after 整套前驱操作范式、极易踩雷的全开区间 (first, last) 语义、7 大链表专属操作，最后实战拉链法哈希桶并奉上 STL 五大序列容器终极选型指南。
---

C++11 在头文件 `<forward_list>` 中引入了 **`std::forward_list`**——它是标准库里**把「零额外抽象开销（Zero-overhead Principle）」贯彻到极致**的容器：它的设计目标只有一个，就是**在内存占用和运行效率上完全追平手写的 C 语言单向链表**。

对照 [cplusplus.com 的 `std::forward_list` 参考文档](https://cplusplus.com/reference/forward_list/forward_list/)，它有两个令人过目难忘的硬核标签：

1. **它是 C++ 整个标准库里唯一刻意不提供 `size()` 成员函数的容器**——因为维护 $O(1)$ 的 `size()` 需要多存一个长度计数器，既多占 8 字节，又会拖慢插删与嫁接；
2. **它彻底抛弃了 `insert`/`erase`/`splice`，改用 `before_begin()` + `*_after` 体系**——因为单链表没有 `prev` 指针，只有站在前驱节点身后才能 $O(1)$ 改链。

如果你读过本博客数据结构专栏的 [手写单链表（SList）](/blog/posts/ds-impl-02-singly-linked-list/) 和 [单指针 vs 二级指针操作单链表](/blog/posts/c-linked-list-single-vs-double-pointer/)，就能瞬间理解 `std::forward_list` 每一个看似「别扭」的接口背后的精妙用意。

先用一张对比表，把 `std::forward_list` 和上一篇讲的 [`std::list`](/blog/posts/cpp-stl-list-complete-guide/) 彻底拆开看：

| 对比维度              | `std::list<T>`（双向链表）             | **`std::forward_list<T>`（单向链表）**                      |
| :-------------------- | :------------------------------------- | :---------------------------------------------------------- |
| **容器头自身大小**    | 通常 16–24 字节（哨兵双指针 + 计数器） | **仅 8 字节（单根头指针，64 位下）**                        |
| **每节点指针开销**    | 2 根指针（16 字节/节点）               | **1 根指针（8 字节/节点，直接省一半）**                     |
| **遍历方向**          | 双向（`++it` / `--it`、`rbegin`）      | **仅单向（只支持 `++it`，无反向迭代器）**                   |
| **提供 `size()`？**   | ✅ $O(1)$                              | ❌ **刻意不提供**（需用 `std::distance` $O(n)$）            |
| **支持尾部操作？**    | ✅ `back`/`push_back`/`pop_back`       | ❌ **仅支持头部**（`front`/`push_front`/`pop_front`）       |
| **插删 / 嫁接接口**   | `insert` / `erase` / `splice`（前插）  | **`insert_after` / `erase_after` / `splice_after`（后插）** |
| **区间删除/嫁接约定** | 左闭右开 `[first, last)`               | **全开区间 `(first, last)`（首尾均不含！）**                |
| **迭代器/引用稳定性** | 最稳                                   | **同样最稳（插/排/嫁接均不失效）**                          |

## Table of contents

---

## 一、类模板声明、极简内存模型与成员类型

### 1.1 类模板定义与模板参数

使用 `std::forward_list` 需包含头文件 `<forward_list>`：

```cpp
#include <forward_list>

template <class T, class Alloc = std::allocator<T>>
class forward_list;
```

- **`T`（`value_type`）**：元素类型。与 `std::list` 一样，支持存放不可拷贝、不可移动的对象（如 `std::mutex`）；
- **`Alloc`（`allocator_type`）**：空间配置器，默认 `std::allocator<T>`，可通过 `fl.get_allocator()` 获取。

### 1.2 极致精简的内存布局：`before_begin()` 的物理意义

在 64 位平台上，一个空的 `std::forward_list<T>` 对象本身通常只包含**一根指向首节点的指针（`sizeof == 8` 字节）**：

```text
  栈上 forward_list 对象 (仅 8 字节)
  +----------+
  | head_ptr | ---> +------+------+    +------+------+    +------+------+
  +----------+      |  10  | next | -> |  20  | next | -> |  30  | null |
       ^            +------+------+    +------+------+    +------+------+
       |                 ^                                          ^
  before_begin()       begin()                                    end() (空哨兵)
  (不可解引用!)
```

这个结构直接解释了 `std::forward_list` 的全部取舍：

1. **为什么 `sizeof(std::forward_list<int>)` 比 `std::vector<int>`（24B）和 `std::list<int>`（16–24B）都小得多？**
   如果你要开一个包含 100 万个桶的哈希表（`std::vector<std::forward_list<Entry>>`），空桶数组本身只需 8 MB，而换成 `std::list` 或 `std::vector` 直接暴涨到 16–24 MB！
2. **为什么必须引入 `before_begin()`？**
   单链表删除或插入节点时必须修改**前驱节点的 `next` 指针**；但首节点（`begin()`）前面原本没有节点。于是标准规定了一个指向「虚拟头前位置」的哨兵迭代器 **`before_begin()`**，让 `insert_after(before_begin(), x)` 和 `erase_after(before_begin())` 可以用统一逻辑操作表头，彻底告别特判！

### 1.3 成员类型（Member Types）速查

注意：`std::forward_list` 只有 **10 个成员类型**——因为不支持反向遍历，刻意去掉了 `reverse_iterator` 与 `const_reverse_iterator`：

| 成员类型          | 典型定义（默认配置器）             | 说明                                         |
| :---------------- | :--------------------------------- | :------------------------------------------- |
| `value_type`      | `T`                                | 元素类型                                     |
| `allocator_type`  | `Alloc`                            | 配置器类型（默认 `std::allocator<T>`）       |
| `reference`       | `value_type&`                      | 元素左值引用                                 |
| `const_reference` | `const value_type&`                | 只读元素引用                                 |
| `pointer`         | `value_type*`                      | 元素指针（经由 `allocator_traits` 推导）     |
| `const_pointer`   | `const value_type*`                | 只读元素指针                                 |
| `iterator`        | **前向迭代器（Forward Iterator）** | **仅支持 `++it`**，不支持 `--it`、`+ n`、`<` |
| `const_iterator`  | 只读前向迭代器                     | 指向元素不可修改                             |
| `difference_type` | 通常为 `std::ptrdiff_t`            | 有符号整型                                   |
| `size_type`       | 通常为 `std::size_t`               | 无符号整型                                   |

---

## 二、构造、访问、容量与 6 个迭代器接口

### 2.1 接口极简清单

- **构造函数**：同样支持 6 种完整重载（default / fill / range / copy / move / `initializer_list`）及 C++17 CTAD；
- **迭代器（6 个）**：`before_begin()` / `cbefore_begin()`、`begin()` / `cbegin()`、`end()` / `cend()`；
- **容量（仅 2 个）**：只有 `empty()`（$O(1)$）和 `max_size()`（$O(1)$）——**没有 `size()`**！
- **元素访问（仅 1 个）**：只有 `front()`——**没有 `back()`、`operator[]`、`at()`、`data()`**！

```cpp title="std::forward_list 构造、sizeof 实测与求长度姿势"
#include <forward_list>
#include <iostream>
#include <iterator>
#include <list>
#include <vector>

int main() {
    std::forward_list<int> fl1;                    // default: 空单链表
    std::forward_list<int> fl2(4, 99);             // fill: [99, 99, 99, 99]
    std::forward_list<int> fl3{10, 20, 30, 40};    // initializer_list
    std::forward_list fl4{1, 2, 3};                // C++17 CTAD -> std::forward_list<int>

    // 求长度的唯一标准方法：std::distance（耗时 O(n)）
    auto len = std::distance(fl3.cbegin(), fl3.cend());

    // 对比容器头大小（Release 下 forward_list 通常为 8 字节，远小于 vector/list）
    std::cout << "fl3.front() = " << fl3.front()
              << ", length = " << len
              << ", fl1.empty() = " << std::boolalpha << fl1.empty()
              << ", fl2.front() = " << fl2.front()
              << ", fl4.front() = " << fl4.front() << '\n';
    std::cout << "sizeof(forward_list<int>) = " << sizeof(std::forward_list<int>)
              << ", sizeof(list<int>) = " << sizeof(std::list<int>)
              << ", sizeof(vector<int>) = " << sizeof(std::vector<int>) << '\n';
    return 0;
}
```

> [!WARNING]
> **严禁解引用 `before_begin()`**！`*fl.before_begin()` 是未定义行为（UB）。它只能作为参数传给 `insert_after`、`emplace_after`、`erase_after`、`splice_after`，或者通过 `++it` 向前走一步到达 `begin()`。

---

## 三、核心范式：全量修改器与 `*_after` 体系

`std::forward_list` 提供 **10 个修改器成员函数**，所有按位置修改的接口都统一带上 **`_after`** 后缀：

| 成员函数                                          | 时间复杂度        | 说明                                                                                    |
| :------------------------------------------------ | :---------------- | :-------------------------------------------------------------------------------------- |
| `push_front(x)`                                   | **$O(1)$**        | 在头部插入元素（左值拷贝，右值移动）                                                    |
| `emplace_front(args...)`                          | **$O(1)$**        | 在头部原地构造（C++17 起返回新元素引用 `reference`）                                    |
| `pop_front()`                                     | **$O(1)$**        | 销毁并弹出首节点（空链表调用是 UB）                                                     |
| **`insert_after(pos, ...)`**                      | 单元素 **$O(1)$** | 在 `pos` **之后**插入单个 / 多个 / 区间 `[f, l)` / 列表，返回**最后一个新元素**的迭代器 |
| **`emplace_after(pos, args...)`**                 | **$O(1)$**        | 在 `pos` **之后**原地构造单个元素，返回新元素迭代器                                     |
| **`erase_after(pos)` / `erase_after(pos, last)`** | 单节点 **$O(1)$** | 删除 `pos` 后的单节点，或**全开区间 `(pos, last)`**，返回被删区段后第一个节点的迭代器   |
| `assign(...)`                                     | $O(n)$            | 覆盖替换为填充 / 区间 / 列表内容                                                        |
| `resize(n, val)`                                  | $O(n)$            | 调整长度为 `n`（需要遍历到第 `n` 个节点）                                               |
| `swap(other)`                                     | **$O(1)$**        | 仅交换头指针                                                                            |
| `clear()`                                         | $O(n)$            | 销毁并释放全部节点                                                                      |

### 3.1 高频细节：`insert_after` 与 `erase_after` 的两个反直觉点

1. **`insert_after` 返回的是「最后一个被插入的元素」而不是第一个！**
   为什么？因为这是单链表——返回最后一个新节点的迭代器，你就能用 `it = fl.insert_after(it, val);` 一路顺着链表往后连续尾插，完全不用重新找尾巴！
2. **`erase_after(first, last)` 删的是全开区间 `(first, last)`！**
   `first` 自己不会被删，`last` 自己也不会被删，只删除严格夹在它俩中间的节点！（而 `insert_after(pos, first, last)` 读取外部源区间依然是常规的左闭右开 `[first, last)`，切勿混淆！）

### 3.2 顺手学会单链表专属的「双指针（前驱 + 当前）」遍历删除模板

在 `std::list` 里可以单指针 `cur = lst.erase(cur)`；但在 `std::forward_list` 里要删除满足条件的当前节点，必须始终同步维护 **`prev`（初始化为 `before_begin()`）** 和 **`curr`（初始化为 `begin()`）**：

```cpp title="before_begin、*_after 链式插入与双指针安全删除"
#include <forward_list>
#include <iostream>

void print_fl(const char* tag, const std::forward_list<int>& fl) {
    std::cout << tag << ": [";
    bool first = true;
    for (int x : fl) {
        if (!first) std::cout << ", ";
        first = false;
        std::cout << x;
    }
    std::cout << "]\n";
}

int main() {
    // 1. 借 before_begin() + emplace_after / insert_after 顺序追加元素（O(1) 每步）
    std::forward_list<int> fl;
    auto tail = fl.before_begin();
    for (int v : {10, 20, 30, 40, 50}) {
        tail = fl.emplace_after(tail, v); // 每次返回最新尾节点迭代器！
    }
    print_fl("after build", fl); // [10, 20, 30, 40, 50]

    // 2. 在表头前插入（等价于 push_front）
    fl.insert_after(fl.before_begin(), 5);
    print_fl("after insert before_begin", fl); // [5, 10, 20, 30, 40, 50]

    // 3. 范围 erase_after：全开区间 (first, last)！
    // 下面删除严格夹在 10 和 40 之间的 [20, 30]，10 和 40 本身都保留！
    auto it_10 = std::next(fl.begin(), 1); // 指向 10
    auto it_40 = std::next(fl.begin(), 4); // 指向 40
    fl.erase_after(it_10, it_40);
    print_fl("after erase_after(10, 40)", fl); // [5, 10, 40, 50]

    // 4. 双指针（prev + curr）循环条件删除：删掉所有能被 10 整除且 < 50 的数
    auto prev = fl.before_begin();
    auto curr = fl.begin();
    while (curr != fl.end()) {
        if (*curr % 10 == 0 && *curr < 50) {
            curr = fl.erase_after(prev); // prev 不动，curr 自动接住下一个有效节点！
        } else {
            prev = curr;
            ++curr;
        }
    }
    print_fl("after conditional erase", fl); // [5, 50]
    return 0;
}
```

---

## 四、7 大链表专属操作（Operations）与开区间 `splice_after`

和 `std::list` 对偶，`std::forward_list` 也自带 7 个零拷贝节点级专属操作：

| 专属操作              | 时间复杂度                          | 关键细节                                                                                                     |
| :-------------------- | :---------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| **`splice_after`**    | 单节点 **$O(1)$**；整表/区间 $O(k)$ | 将另一单链表的节点零拷贝接到 `pos` **之后**；单节点参数 `i` 指向**目标前驱**，区间为**全开 `(first, last)`** |
| **`remove(val)`**     | $O(n)$                              | 直接摘链并析构所有等于 `val` 的节点（C++20 起返回删除个数 `size_type`）                                      |
| **`remove_if(pred)`** | $O(n)$                              | 直接摘链并析构所有满足谓词的节点（C++20 起返回删除个数 `size_type`）                                         |
| **`unique(pred?)`**   | $O(n)$                              | **仅删除相邻重复节点**（全局去重请先 `sort()` 再 `unique()`！）                                              |
| **`merge(other)`**    | $O(n + m)$                          | 零拷贝**稳定归并**两个已排序单链表，`other` 变空                                                             |
| **`sort(comp?)`**     | $O(n \log n)$                       | 单链表专属**稳定归并排序**，只改指针不拷贝/移动元素                                                          |
| **`reverse()`**       | $O(n)$                              | 原地三指针翻转单链表，`noexcept`，迭代器/引用全部有效                                                        |

> [!CAUTION]
> **为什么 `forward_list::splice_after(pos, other)` 整表嫁接不是 $O(1)$，而是 $O(\text{other 长度})$？**
> 因为 `other` 是没有尾指针的单链表！想把整条 `other` 插到 `pos` 之后，必须把 `other` 的**最后一个节点的 `next`** 指向 `pos->next`——为了找到 `other` 的最后一个节点，必须从头走到尾（$O(m)$）。
> 只有**单节点嫁接 `splice_after(pos, other, before_target)`** 不需要找尾巴，是严格的 **$O(1)$**！

```cpp title="std::forward_list 七大专属操作一站式演示"
#include <forward_list>
#include <iostream>

void show(const char* tag, const std::forward_list<int>& fl) {
    std::cout << tag << ": [";
    bool first = true;
    for (int x : fl) {
        if (!first) std::cout << ", ";
        first = false;
        std::cout << x;
    }
    std::cout << "]\n";
}

int main() {
    // 1. splice_after：注意单节点传入的是「目标的前驱」，区间传入的是「全开区间 (first, last)」！
    std::forward_list<int> a{1, 2, 3};
    std::forward_list<int> b{10, 20, 30, 40};

    // 单节点 O(1) 嫁接：传入 b.begin()（指向 10），实际转移的是它后面的 20！
    a.splice_after(a.before_begin(), b, b.begin());
    show("after single splice_after a", a); // [20, 1, 2, 3]
    show("after single splice_after b", b); // [10, 30, 40]

    // 全开区间嫁接：传入 (b.begin(), b.end()) -> 跳过 10，转移 [30, 40] 到 a 表头之后
    a.splice_after(a.begin(), b, b.begin(), b.end());
    show("after range splice_after a", a);  // [20, 30, 40, 1, 2, 3]
    show("after range splice_after b", b);  // [10]

    // 2. remove / remove_if
    a.remove(30);
    a.remove_if([](int x) { return x >= 40; });
    show("after remove/remove_if", a);      // [20, 1, 2, 3]

    // 3. sort + unique（全局去重必须先 sort）
    std::forward_list<int> dup{4, 1, 3, 1, 4, 2};
    dup.sort();
    dup.unique();
    show("after sort + unique", dup);       // [1, 2, 3, 4]

    // 4. merge（归并两个有序单链表）与 reverse
    a.sort();                               // [1, 2, 3, 20]
    a.merge(dup);                           // dup 变空 -> a: [1, 1, 2, 2, 3, 3, 4, 20]
    a.reverse();
    show("after merge + reverse", a);       // [20, 4, 3, 3, 2, 2, 1, 1]
    return 0;
}
```

### 非成员重载与迭代器失效规则

- 非成员重载同样提供字典序关系运算符（`==`, `!=`, `<`, `<=`, `>`, `>=` 及 C++20 `<=>`）和 $O(1)$ `std::swap(a, b)`；
- 失效规则与 `std::list` 一致，**稳如磐石**：所有插入、`splice_after`、`merge`、`sort`、`reverse`、`swap` **均不使任何现有迭代器、指针和引用失效**；删除类操作（`erase_after`、`pop_front`、`remove`、`unique`、`resize` 缩小）**仅使被删节点自身失效**。

---

## 五、经典工程实战：用 `std::vector<std::forward_list<Entry>>` 写极致紧凑的拉链哈希表

`std::forward_list` 在真实工程中最常大放异彩的场景之一，就是**需要海量极短链表的场合**——典型代表是 **拉链法哈希表（Separate-Chaining Hash Table）** 和 **稀疏图邻接表**：

- 每个空桶仅占 **8 字节**（相比 `std::list` 省去双指针和长度计数器的 16 字节，相比 `std::vector` 省去三指针的 16 字节）；
- 每个桶内平均只有 1–2 个节点，单向扫描极快，且插入直接 `emplace_front`（$O(1)$），删除用 `before_begin()` + `erase_after()`（$O(1)$ 摘链）！

```cpp title="基于 std::forward_list 的紧凑拉链法哈希表"
#include <cassert>
#include <forward_list>
#include <functional>
#include <iostream>
#include <optional>
#include <string>
#include <vector>

template <typename K, typename V>
class CompactHashMap {
public:
    explicit CompactHashMap(std::size_t bucket_count = 16)
        : buckets_(bucket_count) {}

    void put(const K& key, V value) {
        auto& bucket = buckets_[bucket_index(key)];
        for (auto& [k, v] : bucket) {
            if (k == key) {
                v = std::move(value);
                return;
            }
        }
        bucket.emplace_front(key, std::move(value)); // O(1) 头插，零多余开销
    }

    std::optional<V> get(const K& key) const {
        const auto& bucket = buckets_[bucket_index(key)];
        for (const auto& [k, v] : bucket) {
            if (k == key) return v;
        }
        return std::nullopt;
    }

    bool erase(const K& key) {
        auto& bucket = buckets_[bucket_index(key)];
        auto prev = bucket.before_begin();
        for (auto curr = bucket.begin(); curr != bucket.end(); prev = curr, ++curr) {
            if (curr->first == key) {
                bucket.erase_after(prev); // O(1) 摘链删除
                return true;
            }
        }
        return false;
    }

private:
    std::size_t bucket_index(const K& key) const {
        return std::hash<K>{}(key) % buckets_.size();
    }

    std::vector<std::forward_list<std::pair<K, V>>> buckets_;
};

int main() {
    CompactHashMap<std::string, int> scores;
    scores.put("Alice", 95);
    scores.put("Bob", 88);
    scores.put("Alice", 99); // 更新已有键

    assert(scores.get("Alice").value() == 99);
    assert(scores.erase("Bob"));
    assert(!scores.get("Bob").has_value());

    std::cout << "CompactHashMap (forward_list buckets) all checks passed!\n";
    return 0;
}
```

---

## 六、避坑清单、现代 C++ 演进与 STL 五大序列容器终极选型表

### 6.1 使用 `std::forward_list` 最容易踩的 4 个坑

1. **混淆半开 `[first, last)` 与全开 `(first, last)`**：
   - `erase_after(first, last)` 和 `splice_after(pos, other, first, last)` 都是**全开区间**，`first` 和 `last` 均不参与操作；
   - `splice_after(pos, other, i)` 转移的是 **`i` 后面的那个元素**，而不是 `i` 自己！
2. **解引用 `before_begin()` 或对其做非法假设**：
   `before_begin()` 是表头前的虚拟哨兵，只能传给 `*_after` 或执行 `++it`，绝不可 `*it` 解引用。
3. **习惯性地调用 `fl.size()` / `fl.push_back()` / `--it` 导致编译失败**：
   记住它是极致精简的单链表：长度用 `std::distance(fl.begin(), fl.end())`（$O(n)$），需要尾部追加请自己维护一个 `tail` 迭代器配合 `emplace_after(tail, ...)`（或直接改用 `std::list` / `std::deque`）。
4. **把 `std::forward_list` 当通用容器**：
   与 `std::list` 一样，它节点分散、CPU 缓存不友好；只有在**明确受限于海量短链表的内存预算**（如百万级哈希桶、稀疏邻接表）或只需单向遍历与极简节点开销时，才优先选用它。

### 6.2 现代 C++（C++11 ~ C++23）演进速查

| 标准版本  | 新增特性                                                | 实用价值                                                               |
| :-------- | :------------------------------------------------------ | :--------------------------------------------------------------------- |
| **C++11** | 引入 `<forward_list>`、`before_begin` 与 `*_after`      | 零额外开销对标手写 C 单链表                                            |
| **C++17** | CTAD、`emplace_front()` 返回 `reference`                | `std::forward_list fl{1, 2, 3};`；头插原地构造直接拿引用               |
| **C++20** | `remove` / `remove_if` / `unique` 改为返回 `size_type`  | 直接获知删除节点个数；同步新增 `std::erase` / `std::erase_if` 与 `<=>` |
| **C++23** | `prepend_range` / `insert_range_after` / `assign_range` | 直接把整个 Ranges 视图批量接入表头或任意节点之后                       |

### 6.3 终极收官：STL 五大序列容器选型一张表

至此，C++ STL 的五款基础序列容器全部通关！把下面这张决策表存进书签，写代码时 5 秒选出最优解：

| 你的核心诉求                                                   | 首选容器                                                        | 原因                                                       |
| :------------------------------------------------------------- | :-------------------------------------------------------------- | :--------------------------------------------------------- |
| **默认首选 / 尾插为主 / 追求极致缓存性能与连续内存**           | [**`std::vector`**](/blog/posts/cpp-stl-vector-complete-guide/) | 连续堆数组，遍历最快，支持 `data()` 与 `std::span`         |
| **长度在编译期固定、体积不大（几十 KB 内）、追求零堆分配**     | [**`std::array`**](/blog/posts/cpp-stl-array-complete-guide/)   | 零开销栈上聚合体，支持 `constexpr`、Tuple 协议与结构化绑定 |
| **首尾双端 $O(1)$ 增删 + 随机访问 / 首尾插入需指针引用稳定**   | [**`std::deque`**](/blog/posts/cpp-stl-deque-complete-guide/)   | 分段连续数组，支持不可移动对象，`queue`/`stack` 默认底层   |
| **频繁已知位置插删 / 需双向遍历 / 零拷贝 `splice` / LRU 缓存** | [**`std::list`**](/blog/posts/cpp-stl-list-complete-guide/)     | 带哨兵双向循环链表，迭代器与引用最稳                       |
| **海量极短单向链表（如百万哈希桶）对每节点/空表内存抠到字节**  | **`std::forward_list`**（本文）                                 | 空表仅 8 字节，每节点仅 1 根指针，零多余计数器             |

---

### 参考资料

- [cplusplus.com — `std::forward_list` Class Template Reference](https://cplusplus.com/reference/forward_list/forward_list/)
- [cplusplus.com — `std::forward_list::before_begin` Reference](https://cplusplus.com/reference/forward_list/forward_list/before_begin/)
- [cplusplus.com — `std::forward_list::erase_after` Reference](https://cplusplus.com/reference/forward_list/forward_list/erase_after/)
- [cplusplus.com — `std::forward_list::splice_after` Reference](https://cplusplus.com/reference/forward_list/forward_list/splice_after/)
