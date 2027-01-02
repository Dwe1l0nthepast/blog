---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:58:30Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::forward_list 速查与实战手册：全量 *_after 函数、before_begin、开区间规则与拉链哈希实战"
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
description: 面向日常查阅与实战的 std::forward_list 完整中文函数手册：开篇提供全量成员函数一图速查表，逐类详解为何刻意不提供 size()、before_begin() 哨兵用法、insert_after/emplace_after/erase_after/splice_after 全部重载与全开区间 (first, last) 规则、双指针安全删除模板及拉链哈希桶实战。
---

```cpp
#include <forward_list>

template <class T, class Alloc = std::allocator<T>>
class forward_list; // C++11 起
```

- **底层结构**：极致轻量单向链表（64 位空表仅占 **8 字节**单根头指针，每节点仅 1 根 `next` 指针，零多余计数器）。
- **核心复杂度**：头部与已知前驱的 `*_after` 插删 $O(1)$ · **STL 唯一刻意不提供 `size()`**（求长度需 `std::distance` $O(n)$）。
- **迭代器类别**：**前向迭代器**（仅支持 `++it`，无 `--it`、无反向迭代器、无尾部操作）。
- **一句话选型**：海量极短单链表且抠字节内存预算时（如百万拉链哈希桶、稀疏邻接表）首选；常规双向链表选 [`std::list`](/blog/posts/cpp-stl-list-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::forward_list`](https://cplusplus.com/reference/forward_list/forward_list/)，按功能分组列出全部常用成员与非成员函数。

| 分类           | 函数 / 语法                                                           | 返回值                         | 复杂度                      | 一句话说明                                                     |
| :------------- | :-------------------------------------------------------------------- | :----------------------------- | :-------------------------- | :------------------------------------------------------------- |
| **构造赋值**   | `forward_list(...)` / `operator=` / `assign`                          | — / `forward_list&` / `void`   | $O(1)$ / $O(n)$             | 6 种构造 + 赋值与覆写（支持 C++17 CTAD）                       |
| **元素访问**   | `front()`                                                             | `T&` / `const T&`              | $O(1)$                      | 仅首元素引用（**无 `back`/`[]`/`at`/`data`**）                 |
| **迭代器**     | **`before_begin()`** / **`cbefore_begin()`**                          | `iterator` / `const_iterator`  | $O(1)$                      | 表头前虚拟哨兵（**严禁解引用**，供 `*_after` 操作表头用）      |
|                | `begin()`/`end()`、`cbegin()`/`cend()`                                | `iterator` / `const_iterator`  | $O(1)$                      | 正向前向迭代器（仅 6 个迭代器，无反向迭代器）                  |
| **容量查询**   | `empty()` / `max_size()`                                              | `bool` / `size_type`           | $O(1)$                      | **无 `size()`**（求长度用 `std::distance(begin, end)`）        |
| **头部修改**   | `push_front(v)` / `pop_front()`                                       | `void`                         | **$O(1)$**                  | 表头插入 / 弹出（无任何 `*_back`）                             |
|                | `emplace_front(args...)`                                              | `void` / C++17 **`T&`**        | **$O(1)$**                  | 表头原地构造                                                   |
| **后插删**     | **`insert_after(pos, ...)`**                                          | `iterator`（**末个新元素**）   | 单元素 **$O(1)$**           | 在 `pos` **之后**插单 / `n` 个 / `[f, l)` / 列表               |
|                | **`emplace_after(pos, args...)`**                                     | `iterator`（新元素）           | **$O(1)$**                  | 在 `pos` **之后**原地构造单元素                                |
|                | **`erase_after(pos)`** / `erase_after(f, l)`                          | `iterator`（被删后继）         | 单节点 **$O(1)$**           | 删 `pos` 后单节点，或**全开区间 `(f, l)`**                     |
| **通用修改**   | `resize(n)` / `resize(n, val)`                                        | `void`                         | $O(n)$                      | 调整长度为 `n`                                                 |
|                | `clear()` / `swap(other)`                                             | `void`                         | $O(n)$ / **$O(1)$**         | 清空所有节点 / $O(1)$ 交换头指针                               |
| **专属操作**   | **`splice_after(pos, other, ...)`**                                   | `void`                         | 单节点 $O(1)$ / 其余 $O(k)$ | 零拷贝接到 `pos` 后；单节点传**前驱**，区间为**全开 `(f, l)`** |
|                | `remove(val)` / `remove_if(pred)`                                     | `void` / C++20 **`size_type`** | $O(n)$                      | 直接摘链析构匹配节点                                           |
|                | `unique()` / `unique(pred)`                                           | `void` / C++20 **`size_type`** | $O(n)$                      | 只删相邻重复（全局去重先 `sort()`）                            |
|                | `merge(other)` / `merge(o, cmp)`                                      | `void`                         | $O(n + m)$                  | 零拷贝稳定归并两个有序单链表                                   |
|                | `sort()` / `sort(cmp)`                                                | `void`                         | $O(n \log n)$               | 单链表专属稳定归并排序                                         |
|                | `reverse()`                                                           | `void`                         | $O(n)$                      | 原地三指针翻转，`noexcept`                                     |
| **观察非成员** | `get_allocator()` / `==` `<` `<=>` / `std::swap` / C++20 `std::erase` | —                              | $O(1)$ / $O(n)$             | 配置器、字典序比较、交换、按值/谓词删                          |

---

## 二、`before_begin()` 与 `*_after` 修改器详解

### 2.1 三条必记的反直觉规则

1. **`before_begin()` 不可解引用**：它指向虚拟头前节点（`std::next(fl.before_begin()) == fl.begin()`），专供 `insert_after` / `emplace_after` / `erase_after` / `splice_after` 操作表头；
2. **`insert_after` 返回的是「最后一个新元素」**：方便用 `tail = fl.insert_after(tail, val);` 一路 $O(1)$ 顺序尾插；
3. **`erase_after(first, last)` 与 `splice_after(pos, other, first, last)` 均为全开区间 `(first, last)`**：首尾 `first` 和 `last` 本身都**不含在内**！（但 `insert_after(pos, first, last)` 拷贝外部源区间仍是常规左闭右开 `[first, last)`！）

```cpp title="before_begin 链式尾插、全开区间 erase_after 与双指针条件删除"
#include <forward_list>
#include <iostream>
#include <iterator>

int main() {
    // 1. 借 before_begin + emplace_after 实现 O(1) 顺序追加
    std::forward_list<int> fl;
    auto tail = fl.before_begin();
    for (int v : {10, 20, 30, 40, 50}) {
        tail = fl.emplace_after(tail, v);
    }
    fl.insert_after(fl.before_begin(), 5); // 表头插 5 -> [5, 10, 20, 30, 40, 50]

    // 2. 全开区间 erase_after(it_10, it_40)：只删 20 和 30，10 与 40 保留！
    auto it_10 = std::next(fl.begin(), 1);
    auto it_40 = std::next(fl.begin(), 4);
    fl.erase_after(it_10, it_40);          // [5, 10, 40, 50]

    // 3. 单链表标准双指针（prev + curr）条件删除
    for (auto prev = fl.before_begin(), curr = fl.begin(); curr != fl.end(); ) {
        if (*curr == 10 || *curr == 40) curr = fl.erase_after(prev);
        else { prev = curr; ++curr; }
    }

    std::cout << "len=" << std::distance(fl.begin(), fl.end()) << ", items: ";
    for (int x : fl) std::cout << x << ' '; // 5 50
    std::cout << '\n';
    return 0;
}
```

---

## 三、7 大专属操作与 `splice_after` 重载详解

### 3.1 `splice_after()` 三种重载（极易传错参数！）

- `dst.splice_after(pos, src)` —— 整表转移到 `pos` 后（需找 `src` 尾节点，耗时 **$O(m)$**）；
- `dst.splice_after(pos, src, before_it)` —— **单节点 $O(1)$ 转移**：注意转移的是 **`before_it` 后面的那一个节点**，不是 `before_it` 本身！
- `dst.splice_after(pos, src, first, last)` —— 转移**全开区间 `(first, last)`** 到 `pos` 后（耗时 $O(k)$）。

```cpp title="splice_after、remove、sort+unique、merge 与 reverse 全量实测"
#include <forward_list>
#include <iostream>

int main() {
    std::forward_list<int> a{1, 2, 3}, b{10, 20, 30, 40};

    // 单节点 O(1) 嫁接：传 b.begin()（指向 10），实际把后面的 20 挪到 a 表头！
    a.splice_after(a.before_begin(), b, b.begin()); // a=[20,1,2,3], b=[10,30,40]

    // 全开区间 (b.begin(), b.end())：跳过 10，把 [30, 40] 接到 a.begin() 之后
    a.splice_after(a.begin(), b, b.begin(), b.end()); // a=[20,30,40,1,2,3], b=[10]

    a.remove(30);
    a.remove_if([](int x) { return x >= 40; }); // [20, 1, 2, 3]

    std::forward_list<int> dup{3, 1, 2, 1, 3};
    dup.sort();
    dup.unique(); // [1, 2, 3]

    a.sort();
    a.merge(dup); // [1, 1, 2, 2, 3, 3, 20]
    a.reverse();
    std::cout << "a: ";
    for (int x : a) std::cout << x << ' ';
    std::cout << "\nb.front=" << b.front() << '\n';
    return 0;
}
```

---

## 四、底层模型、失效规则与拉链哈希实战

```text
  栈对象 (仅 8 字节)
  +----------+
  | head_ptr | ---> [10|next] -> [20|next] -> [30|null]
  +----------+          ^                         ^
       ^             begin()                    end()
  before_begin()
```

- **10 个成员类型**：相比 `std::list` 少了 `reverse_iterator` 与 `const_reverse_iterator`；
- **失效规则**：与 `std::list` 同样坚固——插入、`splice_after`、`merge`、`sort`、`reverse`、`swap` **绝不失效任何现有迭代器/指针/引用**；删除仅令被删节点自身失效。

```cpp title="核心实战：用 std::vector<std::forward_list<Entry>> 构造 8B 空桶拉链哈希表"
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
    explicit CompactHashMap(std::size_t n = 16) : buckets_(n) {}

    void put(const K& k, V v) {
        auto& b = buckets_[std::hash<K>{}(k) % buckets_.size()];
        for (auto& [ek, ev] : b) {
            if (ek == k) { ev = std::move(v); return; }
        }
        b.emplace_front(k, std::move(v));
    }

    bool erase(const K& k) {
        auto& b = buckets_[std::hash<K>{}(k) % buckets_.size()];
        for (auto prev = b.before_begin(), cur = b.begin(); cur != b.end(); prev = cur, ++cur) {
            if (cur->first == k) { b.erase_after(prev); return true; }
        }
        return false;
    }

    std::optional<V> get(const K& k) const {
        for (const auto& [ek, ev] : buckets_[std::hash<K>{}(k) % buckets_.size()]) {
            if (ek == k) return ev;
        }
        return std::nullopt;
    }

private:
    std::vector<std::forward_list<std::pair<K, V>>> buckets_;
};

int main() {
    CompactHashMap<std::string, int> m;
    m.put("Alice", 95);
    m.put("Bob", 88);
    assert(m.get("Alice").value() == 95 && m.erase("Bob") && !m.get("Bob").has_value());
    std::cout << "sizeof(forward_list<int>)=" << sizeof(std::forward_list<int>)
              << ", CompactHashMap passed!\n";
    return 0;
}
```

### 高频避坑与五大序列容器速选

1. **混淆全开 `(first, last)` 与半开 `[first, last)`**：`erase_after` 与 `splice_after` 区间均不含首尾；
2. **解引用 `before_begin()`** 或误调 `size()` / `push_back()` / `--it`；
3. **现代 C++ 增量**：C++17 CTAD、`emplace_front` 返回 `T&`；C++20 `remove`/`unique` 返回 `size_type`、`std::erase`/`std::erase_if`；C++23 `prepend_range`/`insert_range_after`；
4. **五大序列容器一句话速选**：默认选 [`vector`](/blog/posts/cpp-stl-vector-complete-guide/) · 编译期定长选 [`array`](/blog/posts/cpp-stl-array-complete-guide/) · 双端随机选 [`deque`](/blog/posts/cpp-stl-deque-complete-guide/) · 双向稳迭代器选 [`list`](/blog/posts/cpp-stl-list-complete-guide/) · 抠字节海量短单链选 `forward_list`（延伸：[手写单链表](/blog/posts/ds-impl-02-singly-linked-list/)、[单二级指针](/blog/posts/c-linked-list-single-vs-double-pointer/)）。

### 参考资料

- [cplusplus.com — `std::forward_list` Class Template Reference](https://cplusplus.com/reference/forward_list/forward_list/)
- [cplusplus.com — `std::forward_list::before_begin` Reference](https://cplusplus.com/reference/forward_list/forward_list/before_begin/)
- [cplusplus.com — `std::forward_list::erase_after` Reference](https://cplusplus.com/reference/forward_list/forward_list/erase_after/)
- [cplusplus.com — `std::forward_list::splice_after` Reference](https://cplusplus.com/reference/forward_list/forward_list/splice_after/)
