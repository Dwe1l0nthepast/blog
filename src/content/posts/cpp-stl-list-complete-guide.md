---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:58:00Z
title: "C++ STL std::list 完全教程：双向链表模型、7 大专属链表操作、迭代器永不失效与 LRU 缓存实战"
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
  order: 4
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透双向链表 std::list：从带哨兵双向循环链表底层布局、节点指针开销与 C++11 O(1) size() 变革讲起，深入拆解双向迭代器限制、全量修改器、splice/remove/unique/merge/sort/reverse 七大链表专属操作，揭示迭代器与引用最稳失效规则，并用 list + unordered_map + splice 手写 O(1) LRU 缓存，最后厘清缓存局部性与避坑要点。
---

前面三篇我们依次聊完了三款基于连续或分段连续数组的序列容器：[`std::vector`](/blog/posts/cpp-stl-vector-complete-guide/)、[`std::array`](/blog/posts/cpp-stl-array-complete-guide/) 和 [`std::deque`](/blog/posts/cpp-stl-deque-complete-guide/)。今天的主角 **`std::list`** 彻底走出数组阵营——它是 C++ 标准库里的 **双向链表（Doubly-linked list）**。

对照 [cplusplus.com 的 `std::list` 参考文档](https://cplusplus.com/reference/list/list/)，它的核心特征非常鲜明：**在任意已知迭代器位置都能 $O(1)$ 插入、删除和零拷贝转移节点，但代价是彻底放弃随机访问与内存连续性**。

- **顺序容器（Sequence）**：元素按严格线性顺序排列；
- **双向链表（Doubly-linked list）**：每个元素作为独立节点分散存放在堆上，通过前驱（`prev`）和后继（`next`）指针串联，支持双向遍历；
- **配置器感知（Allocator-aware）**：由 `Allocator` 逐节点动态分配与释放堆内存。

如果你看过本博客之前的 [手写单链表实现](/blog/posts/ds-impl-02-singly-linked-list/) 或 [Linux 内核侵入式链表](/blog/posts/intrusive-linked-list/)，再来对比 STL 的四款序列容器，定位立刻清晰：

| 对比维度              | `std::vector<T>`     | `std::deque<T>`       | **`std::list<T>`**                   | `std::forward_list<T>`  |
| :-------------------- | :------------------- | :-------------------- | :----------------------------------- | :---------------------- |
| **底层结构**          | 整块连续动态数组     | 分段连续动态数组      | **带哨兵双向循环链表**               | 单向链表（C++11）       |
| **随机访问 `c[i]`**   | $O(1)$（最快）       | $O(1)$                | ❌ **不支持（需 $O(n)$ 步进）**      | ❌ 不支持               |
| **已知位置插删**      | $O(n)$               | $O(n)$                | **$O(1)$（仅改 4 根指针）**          | $O(1)$（需前驱迭代器）  |
| **零拷贝节点转移**    | ❌ 不支持            | ❌ 不支持             | ✅ **`splice()` 极速嫁接**           | ✅ `splice_after()`     |
| **每元素额外开销**    | 几乎 0（仅预留余量） | 极低                  | **2 个指针（64 位多 16 字节/节点）** | 1 个指针（8 字节/节点） |
| **迭代器类别**        | 连续 / 随机访问      | 随机访问              | **双向迭代器（Bidirectional）**      | 前向迭代器（Forward）   |
| **迭代器/引用稳定性** | 扩容全失效           | 首尾插迭代失效/引用稳 | **最稳（插入/排序/嫁接永不失效）**   | 最稳                    |
| **CPU 缓存友好度**    | 极高                 | 较高                  | **低（节点分散，指针追逐）**         | 低                      |

## Table of contents

---

## 一、模板声明、带哨兵双向循环链表模型与成员类型

### 1.1 类模板声明与模板参数

包含头文件 `<list>` 即可使用：

```cpp
#include <list>

template <class T, class Alloc = std::allocator<T>>
class list;
```

- **`T`（`value_type`）**：元素类型。由于节点间仅通过指针链接、永不整体搬家，**即使 `T` 既不可拷贝也不可移动（如 `std::mutex`），也能顺利 `emplace_back`、`splice` 甚至 `sort`**；
- **`Alloc`（`allocator_type`）**：默认 `std::allocator<T>`，可通过 `lst.get_allocator()` 获取配置器副本（底层节点配置器原理可参考 [SGI STL 双层空间配置器剖析](/blog/posts/sgi-stl-two-level-allocator/)）。

### 1.2 底层内存模型与 C++11 的 `O(1) size()` 变革

主流标准库中，`std::list` 普遍实现为 **带哨兵头节点（Sentinel / Dummy Node）的双向循环链表**：

```text
  哨兵节点 (end() 指向此处，不存有效数据)
  +------+------+
  | prev | next | <---------------------------------------------+
  +--+---+--+---+                                               |
     |      |                                                   |
     |      v                                                   |
     |   +------+------+------+      +------+------+------+     |
     |   | prev |  10  | next | <--> | prev |  20  | next | <---+
     |   +------+------+------+      +------+------+------+
     |      ^                           ^
     |      |                           |
     |   begin()                     --end() (最后一个元素)
     +----------------------------------+
```

这种设计带来两个非常优雅的结果：

1. **头尾操作零特殊判断**：空链表时哨兵节点的 `prev` 和 `next` 都指向自己，`begin() == end()`；在任何位置插入或删除都不需要写 `if (head == nullptr)` 的边界分支；
2. **`--end()` 合法有效**：反向遍历 `rbegin()` 可以瞬间定位到最后一个真实节点。

> [!NOTE]
> **一条必知的 C++ 标准历史变革：`size()` 从 C++11 起严格保证 $O(1)$！**
> 在 C++98 时期，标准允许 `std::list::size()` 为 $O(n)$（遍历计数）以换取跨链表范围 `splice()` 为 $O(1)$。从 **C++11** 开始，标准一锤定音：**`std::list::size()` 必须为 $O(1)$**（容器内部维护一个计数器）。代价是**跨链表的范围 `splice(pos, other, first, last)` 变成 $O(k)$**（需要统计区间长度 $k$ 来更新两个链表的计数器）；而同链表内范围 `splice`、单节点 `splice`、整表 `splice` 依然全部严格 $O(1)$！

### 1.3 成员类型（Member Types）速查

同样具备 12 个标准成员类型，唯一需要重点划线的就是 **`iterator` 是双向迭代器（Bidirectional Iterator）**：

| 成员类型                 | 典型定义（默认配置器）                   | 说明                                               |
| :----------------------- | :--------------------------------------- | :------------------------------------------------- |
| `value_type`             | `T`                                      | 元素类型                                           |
| `allocator_type`         | `Alloc`                                  | 配置器类型（默认 `std::allocator<T>`）             |
| `reference`              | `value_type&`                            | 元素左值引用                                       |
| `const_reference`        | `const value_type&`                      | 只读元素引用                                       |
| `pointer`                | `value_type*`                            | 元素指针                                           |
| `const_pointer`          | `const value_type*`                      | 只读元素指针                                       |
| `iterator`               | **双向迭代器（Bidirectional Iterator）** | 仅支持 `++` / `--`，**不支持 `+ n` / `- n` / `<`** |
| `const_iterator`         | 只读双向迭代器                           | 指向元素不可修改                                   |
| `reverse_iterator`       | `std::reverse_iterator<iterator>`        | 反向迭代器                                         |
| `const_reverse_iterator` | `std::reverse_iterator<const_iterator>`  | 只读反向迭代器                                     |
| `difference_type`        | 通常为 `std::ptrdiff_t`                  | 有符号整型                                         |
| `size_type`              | 通常为 `std::size_t`                     | 无符号整型                                         |

---

## 二、构造、访问、容量与双向迭代器限制

### 2.1 接口精简对照：哪些函数被「刻意砍掉」了？

- **元素访问（仅 2 个）**：只有 `front()` 和 `back()`——**没有 `operator[]`、`at()`、`data()`**（不支持下标随机访问，内存也不连续）；
- **容量查询（仅 3 个）**：只有 `empty()`、`size()`、`max_size()`——**没有 `capacity()`、`reserve()`、`shrink_to_fit()`**（节点按需逐个申请和释放，不存在预分配连续容量）；
- **迭代器（8 个）**：`begin()` / `end()`、`cbegin()` / `cend()`、`rbegin()` / `rend()`、`crbegin()` / `crend()`。

### 2.2 双向迭代器的正确步进姿势

由于 `std::list::iterator` 不支持 `it + 3` 或 `it1 < it2`，移动若干步或计算两个迭代器间距必须借助 `<iterator>` 里的标准工具函数（均耗时 $O(|n|)$）：

- **`std::advance(it, n)`**：原地把 `it` 向前（$n > 0$）或向后（$n < 0$）走 $n$ 步；
- **`std::next(it, n)` / `std::prev(it, n)`**（C++11）：不修改原迭代器，返回偏移后的新迭代器；
- **`std::distance(first, last)`**：计算两个迭代器之间的元素个数。

```cpp title="std::list 构造、双向迭代器步进与常见禁忌"
#include <iostream>
#include <iterator>
#include <list>
#include <utility>

int main() {
    // 6 种构造方式与 vector/deque 保持一致
    std::list<int> l1;                    // default: 空链表
    std::list<int> l2(4, 10);             // fill: [10, 10, 10, 10]
    int arr[] = {1, 2, 3, 4, 5};
    std::list<int> l3(arr, arr + 5);      // range: [1, 2, 3, 4, 5]
    std::list<int> l4(l3);                // copy
    std::list<int> l5(std::move(l4));     // move: O(1) 接管节点
    std::list<int> l6{100, 200, 300};     // initializer_list
    std::list l7{7, 8, 9};                // C++17 CTAD -> std::list<int>

    // ❌ 错误：双向迭代器不支持下标与算术加减！
    // auto bad = l5.begin() + 2;
    // int x = l5[2];

    // ✅ 正确：用 std::next / std::prev / std::advance（耗时 O(n)）
    auto it = std::next(l5.begin(), 2);   // 指向第 3 个元素 (3)
    auto last = std::prev(l5.end());      // 指向最后一个元素 (5)

    std::cout << "front=" << l5.front()
              << ", *it=" << *it
              << ", back=" << *last
              << ", size=" << l5.size()
              << ", l1.empty=" << std::boolalpha << l1.empty()
              << ", l2.front=" << l2.front()
              << ", l6.size=" << l6.size()
              << ", l7.back=" << l7.back() << '\n';
    return 0;
}
```

---

## 三、全量修改器（Modifiers）

`std::list` 提供 **13 个修改器成员函数**，最大的亮点在于 **任意位置的单元素 `insert` / `emplace` / `erase` 都是严格的 $O(1)$**（前提是你手里已经拿到了目标位置的迭代器）：

| 成员函数                                   | 时间复杂度               | 说明                                                             |
| :----------------------------------------- | :----------------------- | :--------------------------------------------------------------- |
| `push_front(x)` / `emplace_front(args...)` | **$O(1)$**               | 在链表头部插入 / 原地构造（C++17 `emplace_front` 返回引用）      |
| `pop_front()`                              | **$O(1)$**               | 销毁并弹出首节点（空链表调用是 UB）                              |
| `push_back(x)` / `emplace_back(args...)`   | **$O(1)$**               | 在链表尾部插入 / 原地构造（C++17 `emplace_back` 返回引用）       |
| `pop_back()`                               | **$O(1)$**               | 销毁并弹出尾节点（空链表调用是 UB）                              |
| `insert(pos, ...)`                         | 单元素 **$O(1)$**        | 在 `pos` 前插入单元素 / 多个 / 区间 / 列表，返回首个新节点迭代器 |
| `emplace(pos, args...)`                    | **$O(1)$**               | C++11：在 `pos` 前原地构造单节点                                 |
| `erase(pos)` / `erase(f, l)`               | 单节点 **$O(1)$**        | 删除单个节点或 `[f, l)` 区间，返回后继节点的有效迭代器           |
| `assign(...)`                              | $O(n)$                   | 覆盖替换为填充 / 区间 / 列表内容                                 |
| `resize(n, val)`                           | $O(\|n - \text{size}\|)$ | 增删尾部节点使长度变为 `n`                                       |
| `swap(other)`                              | **$O(1)$**               | 仅交换内部哨兵头节点指针与计数器                                 |
| `clear()`                                  | $O(n)$                   | 析构并释放全部节点                                               |

```cpp title="std::list 常用修改器与循环安全删除"
#include <iostream>
#include <list>

int main() {
    std::list<int> lst{20, 30};
    lst.push_front(10);
    lst.emplace_back(40); // [10, 20, 30, 40]

    // 在 30 之前 O(1) 插入 25
    auto it = lst.begin();
    std::advance(it, 2);
    lst.emplace(it, 25);  // [10, 20, 25, 30, 40]

    // 循环中按迭代器安全删除（被删节点本身失效，必须接住 erase 返回的下一个有效迭代器）
    for (auto cur = lst.begin(); cur != lst.end(); ) {
        if (*cur % 20 == 0) {
            cur = lst.erase(cur); // 删除 20、40
        } else {
            ++cur;
        }
    }

    for (int x : lst) std::cout << x << ' '; // 输出: 10 25 30
    std::cout << '\n';
    return 0;
}
```

---

## 四、`std::list` 真正的王牌：7 个专属链表操作（Operations）

查看 [cplusplus.com 的 Operations 栏目](https://cplusplus.com/reference/list/list/)，你会发现 `std::list` 拥有一套 `vector` 和 `deque` 完全没有的 **7 个专属成员函数**——因为链表改指针就能重排节点，许多原本在通用 `<algorithm>` 里无法工作（或需要大量元素拷贝）的操作，在 `std::list` 内部实现得既快又省拷贝：

| 专属成员函数          | 时间复杂度                | 核心能力与关键注意                                                    |
| :-------------------- | :------------------------ | :-------------------------------------------------------------------- |
| **`splice`**          | $O(1)$（跨表区间 $O(k)$） | **零拷贝嫁接节点**：把另一链表（或自身）的节点直接摘下接到 `pos` 前   |
| **`remove(val)`**     | $O(n)$                    | 直接删除并析构所有等于 `val` 的节点（C++20 返回删除个数 `size_type`） |
| **`remove_if(pred)`** | $O(n)$                    | 直接删除所有满足谓词 `pred` 的节点（C++20 返回删除个数 `size_type`）  |
| **`unique(pred?)`**   | $O(n)$                    | **只删除相邻重复节点**（全局去重请先 `sort()` 再 `unique()`！）       |
| **`merge(other)`**    | $O(n + m)$                | 零拷贝**稳定归并**两个**已排序**链表，`other` 变空                    |
| **`sort(comp?)`**     | $O(n \log n)$             | 链表专属**稳定归并排序**，只改指针不拷贝/移动元素                     |
| **`reverse()`**       | $O(n)$                    | 原地翻转所有节点的 `prev`/`next` 指针，`noexcept`，迭代器不失效       |

### 4.1 重点拆解 `splice()` 的三种重载

`splice` 是 `std::list` 最无可替代的「核武器」——整个过程**不调用任何构造函数、析构函数、拷贝函数或移动函数**，只是把节点的几根指针重新焊到新位置：

1. **整表嫁接**：`dst.splice(pos, src);` —— 把 `src` 所有节点瞬间接到 `dst` 的 `pos` 之前，`src` 变空（严格 **$O(1)$**）；
2. **单节点嫁接**：`dst.splice(pos, src, it);` —— 只把 `src` 中 `it` 指向的那一个节点挪到 `dst` 的 `pos` 之前（严格 **$O(1)$**，**支持 `dst` 和 `src` 是同一个链表**，把某个节点瞬间挪到队头/队尾！）；
3. **区间嫁接**：`dst.splice(pos, src, first, last);` —— 把 `[first, last)` 整段节点挪到 `pos` 之前（同链表内 $O(1)$，跨链表 $O(\text{distance}(first, last))$；注意同链表自嫁接时 `pos` 不能落在 `(first, last)` 区间内部）。

### 4.2 七大专属操作全量实测代码

```cpp title="7 大链表专属操作一站式演示"
#include <iostream>
#include <list>

void print_list(const char* label, const std::list<int>& lst) {
    std::cout << label << ": [";
    bool first = true;
    for (int x : lst) {
        if (!first) std::cout << ", ";
        first = false;
        std::cout << x;
    }
    std::cout << "]\n";
}

int main() {
    // 1. splice：零拷贝节点嫁接
    std::list<int> a{1, 2, 3};
    std::list<int> b{10, 20, 30};
    auto it_20 = std::next(b.begin()); // 指向 b 中的 20

    // 把 b 的单节点 20 挪到 a 的第 2 位前（O(1)，it_20 依然有效且现在属于 a！）
    a.splice(std::next(a.begin()), b, it_20);
    print_list("after single splice a", a); // [1, 20, 2, 3]
    print_list("after single splice b", b); // [10, 30]

    // 同链表自嫁接：把刚挪过来的 20（仍由 it_20 指向！）瞬间提到 a 的表头！
    a.splice(a.begin(), a, it_20);
    print_list("after self splice a", a);   // [20, 1, 2, 3]

    // 2. remove 与 remove_if：直接删节点，无需 erase-remove！
    std::list<int> nums{5, 2, 9, 2, 1, 9, 4, 2};
    nums.remove(2);                         // [5, 9, 1, 9, 4]
    nums.remove_if([](int x) { return x > 8; }); // [5, 1, 4]
    print_list("after remove/remove_if", nums);

    // 3. sort + unique：注意 unique 只删相邻重复项，全局去重必须先 sort！
    std::list<int> dup{3, 1, 2, 1, 3, 2, 2};
    dup.sort();                             // 成员函数稳定排序 -> [1, 1, 2, 2, 2, 3, 3]
    dup.unique();                           // 去除相邻重复 -> [1, 2, 3]
    print_list("after sort + unique", dup);

    // 4. merge：归并两个已排序链表（零拷贝，other 变空）
    std::list<int> m1{1, 4, 7};
    std::list<int> m2{2, 4, 6, 8};
    m1.merge(m2);                           // m1: [1, 2, 4, 4, 6, 7, 8], m2: []
    print_list("after merge m1", m1);
    print_list("after merge m2", m2);

    // 5. reverse：O(n) 原地翻转指针
    m1.reverse();
    print_list("after reverse m1", m1);     // [8, 7, 6, 4, 4, 2, 1]
    return 0;
}
```

---

## 五、非成员重载与「史上最稳」迭代器失效规则

与 `vector` / `deque` 一样，`<list>` 提供非成员关系运算符（`==`, `!=`, `<`, `<=`, `>`, `>=` 及 C++20 `<=>`，按字典序比较）以及 **$O(1)$ `std::swap(l1, l2)`**。

而 `std::list` 在所有顺序容器中最引以为傲的，就是它**近乎坚不可摧的迭代器、指针与引用稳定性**：

| 操作                                                                            | 迭代器、指针与引用的有效性                           |
| :------------------------------------------------------------------------------ | :--------------------------------------------------- |
| `insert`、`emplace`、`push_front`、`push_back`、`emplace_front`、`emplace_back` | **全部保持有效！**（绝不失效）                       |
| **`splice`、`merge`、`swap`**                                                   | **全部保持有效！**（仅归属容器改变，`end()` 除外）   |
| **`sort`、`reverse`**                                                           | **全部保持有效！**（只改了节点的链接顺序，地址未变） |
| `erase`、`pop_front`、`pop_back`、`remove`、`remove_if`、`unique`               | **仅指向被删除元素的失效**，其余全部保持有效         |
| `resize`                                                                        | 变大时**全部有效**；变小时仅被裁掉的元素失效         |
| `clear`、`assign`、`operator=`                                                  | 全部失效                                             |

---

## 六、经典工程实战：`std::list` + `std::unordered_map` + `splice` 实现 $O(1)$ LRU 缓存

如果面试官问你：「**既然 `std::vector` 缓存友好度吊打链表，真实工程里到底什么场景非用 `std::list` 不可？**」——最经典、最无懈可击的答案就是 **LRU（Least Recently Used）缓存**！

设计思路精妙绝伦：

- **`std::list<Entry> cache_`** 按访问时间维护双向链表：表头是最近刚用过的，表尾是最久未用、即将被淘汰的；
- **`std::unordered_map<int, std::list<Entry>::iterator> index_`** 建立 `key → 链表节点迭代器` 的哈希索引；
- **为什么非 `std::list` 不可？**
  1. 因为 `std::list` 插入、删除其他节点或 `splice` 时**哈希表里存的所有旧迭代器永不失效**！
  2. 命中缓存（`get` / 更新 `put`）时，只需一行 **`cache_.splice(cache_.begin(), cache_, it)`**，零内存分配、零对象拷贝，$O(1)$ 把命中的节点直接提到表头！

```cpp title="基于 std::list::splice 的 O(1) LRU 缓存完整实现"
#include <cassert>
#include <iostream>
#include <list>
#include <optional>
#include <unordered_map>

class LRUCache {
public:
    explicit LRUCache(std::size_t cap) : capacity_(cap) {}

    std::optional<int> get(int key) {
        auto map_it = index_.find(key);
        if (map_it == index_.end()) return std::nullopt;

        // ✅ 核心：零分配、零拷贝，O(1) 将命中节点挪到链表表头，且迭代器继续有效！
        cache_.splice(cache_.begin(), cache_, map_it->second);
        return map_it->second->second;
    }

    void put(int key, int value) {
        if (capacity_ == 0) return;

        auto map_it = index_.find(key);
        if (map_it != index_.end()) {
            map_it->second->second = value;
            cache_.splice(cache_.begin(), cache_, map_it->second);
            return;
        }

        // 容量满时 O(1) 淘汰表尾最久未使用的节点
        if (cache_.size() == capacity_) {
            int evict_key = cache_.back().first;
            index_.erase(evict_key);
            cache_.pop_back();
        }

        cache_.emplace_front(key, value);
        index_[key] = cache_.begin();
    }

private:
    std::size_t capacity_;
    std::list<std::pair<int, int>> cache_;
    std::unordered_map<int, std::list<std::pair<int, int>>::iterator> index_;
};

int main() {
    LRUCache lru(2);
    lru.put(1, 100);
    lru.put(2, 200);
    assert(lru.get(1).value() == 100); // 访问 1 -> 顺序变为 [1, 2]

    lru.put(3, 300);                   // 容量满，淘汰表尾 2 -> [3, 1]
    assert(!lru.get(2).has_value());   // 2 已被淘汰
    assert(lru.get(3).value() == 300); // 3 命中
    assert(lru.get(1).value() == 100); // 1 命中

    std::cout << "LRU cache all assertions passed!\n";
    return 0;
}
```

---

## 七、实战高频避坑清单与现代 C++ 演进速查

### 7.1 实战中最容易踩的 4 个高频坑

#### 坑 1：迷信「中间插入 $O(1)$」而滥用 `std::list`，结果反而比 `std::vector` 慢几十倍

这是数据结构课本与现代 CPU 架构之间最著名的一道鸿沟：

- `std::list` 只有在**已经拿到迭代器**时插入删除才是 $O(1)$；如果你得先遍历找位置，每次 `++it` 都是一次跨越不同堆地址的随机指针跳转（Pointer Chasing），CPU 硬件预取器完全失效，触发大量 **L1/L2 Cache Miss**；
- 此外，64 位下每个 `std::list<int>` 节点自身占 24 字节（8B `prev` + 8B `next` + 4B `int` + 4B 对齐填充），加上堆分配器元数据往往达到 32–48 字节，内存占用是 `std::vector<int>` 的 **8–12 倍**！
- **实测经验**：除非确实需要 **稳定的迭代器/引用**（如 LRU Cache、观察者列表）、**频繁 `splice` 转移大对象/不可移动对象**，否则哪怕需要少量中间增删，在数万个小元素的规模下 **`std::vector` 往往依然更快**。

#### 坑 2：误调全局 `std::sort`（编译报错）或 `std::remove`（效率低且多拷贝）

- `std::sort(lst.begin(), lst.end())` → ❌ 直接编译失败（需要随机访问迭代器）→ 改用 **`lst.sort()`**；
- `lst.erase(std::remove(lst.begin(), lst.end(), x), lst.end())` → 虽能编译，但会反复覆盖移动元素值 → 改用 **`lst.remove(x)`**（或 C++20 `std::erase(lst, x)`），直接摘链析构，零元素移动！

#### 坑 3：忘了 `unique()` 只删相邻重复项

`std::list<int> l{1, 2, 1}; l.unique();` 执行完后结果仍然是 `[1, 2, 1]`！需要全局去重请牢记组合拳：**`l.sort(); l.unique();`**。

#### 坑 4：把单链表需求也硬塞进 `std::list`

如果你只需要单向遍历、只需要头部插删，且对每节点 8 字节内存非常敏感（比如成百万条极短邻接表），可以考虑 C++11 的 **`std::forward_list`**——每个节点只存 1 根 `next` 指针，甚至不存 `size` 计数器，空间开销最小。

---

### 7.2 现代 C++（C++11 ~ C++23）对 `std::list` 的演进速查

[cplusplus.com](https://cplusplus.com/reference/list/list/) 主要停留在 C++11/14，下表汇总现代 C++ 对 `std::list` 的关键更新：

| 标准版本  | 新增特性                                                        | 实用价值                                                                                      |
| :-------- | :-------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| **C++11** | `size()` 强制 $O(1)$、`emplace*`、移动语义                      | `size()` 不再有线性遍历雷区，支持原地构造不可移动节点                                         |
| **C++17** | 类模板参数推导（CTAD）、`emplace_front`/`emplace_back` 返回引用 | `std::list lst{1, 2, 3};`；原地构造直接拿到节点引用                                           |
| **C++20** | `remove` / `remove_if` / `unique` 改为返回 `size_type`          | 直接返回本次删除的元素个数（此前为 `void`）；同时新增 `std::erase` / `std::erase_if` 与 `<=>` |
| **C++23** | `prepend_range` / `append_range` / `insert_range`               | 直接把任意 Ranges 视图批量接入表头、表尾或指定位置                                            |

---

### 参考资料

- [cplusplus.com — `std::list` Class Template Reference](https://cplusplus.com/reference/list/list/)
- [cplusplus.com — `std::list::splice` Reference](https://cplusplus.com/reference/list/list/splice/)
- [cplusplus.com — `std::list::sort` Reference](https://cplusplus.com/reference/list/list/sort/)
- [cplusplus.com — `std::list::merge` Reference](https://cplusplus.com/reference/list/list/merge/)
