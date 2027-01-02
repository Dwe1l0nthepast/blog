---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:58:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::list 速查与实战手册：全量成员函数、7 大专属链表操作与 LRU 实战"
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
description: 面向日常查阅与实战的 std::list 完整中文函数手册：开篇提供全量成员函数一图速查表，逐类详解构造/访问/双向迭代器步进、全部 13 个修改器重载与返回值、splice/remove/remove_if/unique/merge/sort/reverse 七大链表专属操作详解，并附带哨兵双向循环链表模型、最稳迭代器失效规则与基于 splice 的 O(1) LRU 缓存实战。
---

```cpp
#include <list>

template <class T, class Alloc = std::allocator<T>>
class list;
```

- **底层结构**：带哨兵头节点的双向循环链表（每节点 64 位下多占 16 字节 `prev`/`next` 指针，C++11 起 `size()` 严格 $O(1)$）。
- **核心复杂度**：头尾与**已知迭代器位置**插删 $O(1)$ · 无随机访问（定位第 $k$ 个需 $O(n)$）· 节点嫁接 `splice` 零拷贝。
- **迭代器类别**：**双向迭代器**（仅支持 `++`/`--`，不支持 `it + n` / `<` / 全局 `std::sort`）。
- **一句话选型**：需要**绝对稳定的迭代器/引用**（如 LRU Cache、观察者链表）或频繁零拷贝 `splice` 转移节点时必选；常规遍历与小元素插删仍优先 [`std::vector`](/blog/posts/cpp-stl-vector-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::list`](https://cplusplus.com/reference/list/list/)，按功能分组列出全部成员与非成员函数。

| 分类           | 函数 / 语法                                                           | 返回值                         | 复杂度                    | 一句话说明                                                |
| :------------- | :-------------------------------------------------------------------- | :----------------------------- | :------------------------ | :-------------------------------------------------------- |
| **构造赋值**   | `list(...)` / `operator=` / `assign`                                  | — / `list&` / `void`           | $O(1)$ / $O(n)$           | 6 种构造 + 拷贝/移动/列表赋值与覆盖                       |
| **元素访问**   | `front()` / `back()`                                                  | `T&` / `const T&`              | $O(1)$                    | 首 / 尾元素引用（**无 `[]`、`at`、`data`**）              |
| **迭代器**     | `begin()`/`end()`、`cbegin()`/`cend()`                                | `iterator` / `const_iterator`  | $O(1)$                    | 正向双向迭代器（移动多步用 `std::next` / `std::advance`） |
|                | `rbegin()`/`rend()`、`crbegin()`/`crend()`                            | `reverse_iterator` 等          | $O(1)$                    | 反向双向迭代器                                            |
| **容量查询**   | `empty()` / `size()` / `max_size()`                                   | `bool` / `size_type`           | $O(1)$                    | C++11 起 `size()` 强制 $O(1)$（无 `capacity`/`reserve`）  |
| **头尾修改**   | `push_front(v)` / `push_back(v)`                                      | `void`                         | **$O(1)$**                | 头 / 尾插入                                               |
|                | `emplace_front(...)` / `emplace_back(...)`                            | `void` / C++17 **`T&`**        | **$O(1)$**                | 头 / 尾原地构造                                           |
|                | `pop_front()` / `pop_back()`                                          | `void`                         | **$O(1)$**                | 弹出并析构首 / 尾节点（空链表调用为 UB）                  |
| **位置修改**   | `insert(pos, ...)` / `emplace(pos, ...)`                              | `iterator`（首新节点）         | 单元素 **$O(1)$**         | 在 `pos` 前插单个 / `n` 个 / 区间 / 列表                  |
|                | `erase(pos)` / `erase(f, l)`                                          | `iterator`（被删后继）         | 单节点 **$O(1)$**         | 删除节点并返回下一有效迭代器                              |
|                | `resize(n)` / `resize(n, val)`                                        | `void`                         | $O(\|n-\text{sz}\|)$      | 尾部增删节点至长度 `n`                                    |
|                | `clear()` / `swap(other)`                                             | `void`                         | $O(n)$ / **$O(1)$**       | 释放全部节点 / $O(1)$ 交换哨兵指针                        |
| **专属操作**   | **`splice(pos, other, ...)`**                                         | `void`                         | $O(1)$（跨表区间 $O(k)$） | **零拷贝节点嫁接**：整表 / 单节点 / 区间                  |
|                | **`remove(val)`** / **`remove_if(p)`**                                | `void` / C++20 **`size_type`** | $O(n)$                    | 直接按值 / 按谓词摘链析构（无需 `erase-remove`）          |
|                | **`unique()`** / **`unique(pred)`**                                   | `void` / C++20 **`size_type`** | $O(n)$                    | **只去相邻重复**（全局去重请先 `sort()` 再 `unique()`）   |
|                | **`merge(other)`** / `merge(o, cmp)`                                  | `void`                         | $O(n + m)$                | 零拷贝**稳定归并**两个已排序链表，`other` 变空            |
|                | **`sort()`** / `sort(cmp)`                                            | `void`                         | $O(n \log n)$             | 链表专属**稳定归并排序**，只改指针不拷贝元素              |
|                | **`reverse()`**                                                       | `void`                         | $O(n)$                    | 原地翻转所有节点指针，`noexcept`                          |
| **观察非成员** | `get_allocator()` / `==` `<` `<=>` / `std::swap` / C++20 `std::erase` | —                              | $O(1)$ / $O(n)$           | 配置器、字典序比较、交换、按值/谓词删                     |

---

## 二、构造、双向迭代器步进与 13 个修改器详解

- **双向迭代器禁忌**：不可写 `lst.begin() + 2` 或 `std::sort(lst.begin(), lst.end())`；移动多步使用 `<iterator>` 中的 **`std::next(it, n)`**、**`std::prev(it, n)`**、**`std::advance(it, n)`**（耗时 $O(|n|)$）；
- **任意已知位置 $O(1)$ 增删**：`insert(pos, ...)` 与 `emplace(pos, ...)` 返回首个新节点迭代器；`erase(pos)` 返回后继有效迭代器，循环条件删除必写 **`cur = lst.erase(cur);`**。

```cpp title="构造、双向迭代器步进、O(1) 插删与循环安全删除"
#include <iostream>
#include <iterator>
#include <list>

int main() {
    std::list<int> l1(3, 10);               // [10, 10, 10]
    std::list l2{10, 20, 30, 40};           // C++17 CTAD -> std::list<int>

    l2.push_front(5);
    auto& tail = l2.emplace_back(50);       // C++17 返回尾节点引用
    tail += 5;                              // 55

    // 双向迭代器用 std::next / std::prev 步进，并在 30 前 O(1) 插入 25
    auto it = std::next(l2.begin(), 3);     // 指向 30
    l2.emplace(it, 25);                     // [5, 10, 20, 25, 30, 40, 55]

    // 循环安全删除所有偶数
    for (auto cur = l2.begin(); cur != l2.end(); ) {
        if (*cur % 2 == 0) cur = l2.erase(cur);
        else ++cur;
    }

    std::cout << "l1.size=" << l1.size() << ", l2: ";
    for (int x : l2) std::cout << x << ' '; // 5 25 55
    std::cout << '\n';
    return 0;
}
```

---

## 三、7 大链表专属操作（Operations）逐一精讲

### 3.1 `splice()` 三种重载（零拷贝节点嫁接）

整个过程**不构造、不析构、不拷贝、不移动任何元素**，仅改指针，且指向被嫁接节点的迭代器与引用**全部保持有效**（只是换了归属链表）：

| 重载形式                            | 作用                                                         | 复杂度（C++11+）          |
| :---------------------------------- | :----------------------------------------------------------- | :------------------------ |
| `dst.splice(pos, src)`              | 将 `src` **整表**接到 `dst` 的 `pos` 前，`src` 变空          | **$O(1)$**                |
| `dst.splice(pos, src, it)`          | 只将 `src` 的**单节点 `it`** 挪到 `pos` 前（可同表自嫁接！） | **$O(1)$**                |
| `dst.splice(pos, src, first, last)` | 将 `[first, last)` 区间挪到 `pos` 前                         | 同表 $O(1)$ / 跨表 $O(k)$ |

> [!NOTE]
> 跨表区间 `splice` 在 C++11 后为 $O(k)$，是为了维护 `size()` 的严格 $O(1)$ 计数器；同表自嫁接时 `pos` 不可落在 `(first, last)` 内部。

### 3.2 `remove` / `remove_if` / `unique` / `merge` / `sort` / `reverse`

- **`lst.remove(val)` / `lst.remove_if(pred)`**：直接删节点（不移动保留元素），**C++20 起返回删除个数 `size_type`**；
- **`lst.unique()` / `lst.unique(bin_pred)`**：**仅删除相邻重复项**！全局去重请先 `lst.sort()` 再 `lst.unique()`（C++20 起返回删除个数）；
- **`lst.merge(other)` / `lst.merge(other, comp)`**：要求两个链表**已按同一规则排好序**，零拷贝稳定归并（`other` 变空，相等元素原链表在前）；
- **`lst.sort()` / `lst.sort(comp)`**：$O(n \log n)$ **稳定归并排序**，只改指针（可对不可移动对象排序）；
- **`lst.reverse()`**：$O(n)$ 原地翻转指针，`noexcept`，迭代器不失效。

```cpp title="7 大专属链表操作全量实测"
#include <iostream>
#include <iterator>
#include <list>

void show(const char* tag, const std::list<int>& l) {
    std::cout << tag << ": [";
    bool first = true;
    for (int x : l) {
        if (!first) std::cout << ", ";
        first = false;
        std::cout << x;
    }
    std::cout << "]\n";
}

int main() {
    // 1. splice：单节点跨表嫁接 + 同表自嫁接提至表头
    std::list<int> a{1, 2, 3}, b{10, 20, 30};
    auto it20 = std::next(b.begin());
    a.splice(std::next(a.begin()), b, it20); // a=[1,20,2,3], b=[10,30]
    a.splice(a.begin(), a, it20);            // 自嫁接：a=[20,1,2,3]（it20 始终有效！）
    show("a after splice", a);

    // 2. remove / remove_if（C++20 返回删除个数）
    std::list<int> c{5, 2, 9, 2, 1, 9};
    c.remove(2);
    c.remove_if([](int x) { return x > 8; }); // [5, 1]
    show("c after remove", c);

    // 3. sort + unique（先排序再去相邻重复）
    std::list<int> d{3, 1, 2, 1, 3, 2};
    d.sort();
    d.unique(); // [1, 2, 3]
    show("d after sort+unique", d);

    // 4. merge（归并两个有序链表）+ reverse
    a.sort();   // [1, 2, 3, 20]
    a.merge(d); // d 变空 -> a=[1, 1, 2, 2, 3, 3, 20]
    a.reverse();
    show("a after merge+reverse", a);
    return 0;
}
```

---

## 四、底层模型、最稳失效规则与 LRU 实战

### 4.1 带哨兵双向循环链表与失效规则

```text
  哨兵 (end())
  +------+------+
  | prev | next | <---------------------------------------------+
  +--+---+--+---+                                               |
     |      v                                                   |
     |   [prev|10|next] <--> [prev|20|next] <-------------------+
     +-------------------------------^ (back / --end())
```

- **插入 / `splice` / `merge` / `sort` / `reverse` / `swap`**：**所有现有迭代器、指针与引用绝不失效**（`splice`/`merge`/`swap` 仅改变归属容器）；
- **`erase` / `pop_front` / `pop_back` / `remove` / `unique`**：**仅被删节点失效**，其余全部保持有效；
- 12 个标准成员类型与 `std::vector` 同名，其中 `iterator` 为**双向迭代器**。

### 4.2 核心实战：`std::list` + `std::unordered_map` + `splice` 实现 $O(1)$ LRU 缓存

```cpp title="基于 std::list::splice 的 O(1) LRU 缓存"
#include <cassert>
#include <iostream>
#include <list>
#include <optional>
#include <unordered_map>

class LRUCache {
public:
    explicit LRUCache(std::size_t cap) : cap_(cap) {}

    std::optional<int> get(int key) {
        auto it = idx_.find(key);
        if (it == idx_.end()) return std::nullopt;
        cache_.splice(cache_.begin(), cache_, it->second); // O(1) 零分配提到表头
        return it->second->second;
    }

    void put(int key, int val) {
        if (auto it = idx_.find(key); it != idx_.end()) {
            it->second->second = val;
            cache_.splice(cache_.begin(), cache_, it->second);
            return;
        }
        if (cache_.size() == cap_) {
            idx_.erase(cache_.back().first);
            cache_.pop_back();
        }
        cache_.emplace_front(key, val);
        idx_[key] = cache_.begin();
    }

private:
    std::size_t cap_;
    std::list<std::pair<int, int>> cache_;
    std::unordered_map<int, std::list<std::pair<int, int>>::iterator> idx_;
};

int main() {
    LRUCache lru(2);
    lru.put(1, 100);
    lru.put(2, 200);
    assert(lru.get(1).value() == 100);
    lru.put(3, 300);
    assert(!lru.get(2).has_value() && lru.get(3).value() == 300);
    std::cout << "LRU cache passed!\n";
    return 0;
}
```

### 高频 4 坑与现代 C++ 演进

1. **缓存局部性误区**：节点分散且每节点多 16B 指针，需要遍历定位时 Cache Miss 严重，数万小元素往往不如 `std::vector` 快；
2. **误调全局 `std::sort`（编译报错）或 `std::remove`（多余拷贝）**：一律改用成员函数 **`lst.sort()`** 与 **`lst.remove()`**；
3. **忘了 `unique()` 只删相邻重复**：全局去重必须先 `sort()`；
4. **现代 C++ 增量**：C++11 `size()` 强制 $O(1)$；C++17 CTAD、`emplace_*` 返回 `T&`；C++20 `remove`/`remove_if`/`unique` 返回 `size_type`、`std::erase`/`std::erase_if`；C++23 `prepend_range`/`append_range`/`insert_range`（延伸阅读：[手写单链表](/blog/posts/ds-impl-02-singly-linked-list/)、[内核侵入式链表](/blog/posts/intrusive-linked-list/)）。

### 参考资料

- [cplusplus.com — `std::list` Class Template Reference](https://cplusplus.com/reference/list/list/)
- [cplusplus.com — `std::list::splice` Reference](https://cplusplus.com/reference/list/list/splice/)
- [cplusplus.com — `std::list::sort` Reference](https://cplusplus.com/reference/list/list/sort/)
- [cplusplus.com — `std::list::merge` Reference](https://cplusplus.com/reference/list/list/merge/)
