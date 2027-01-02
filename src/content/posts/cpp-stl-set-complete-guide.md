---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:04:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::set 速查与实战手册：全量成员函数、二分范围查询、节点抽离与冲突检测模板"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 红黑树
  - 关联容器
  - 现代 C++
series:
  name: C++
  group: STL 有序关联容器
  groupOrder: 5
  order: 1
description: 面向日常查阅与实战的 std::set 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，逐类详解构造与自定义比较器、增删全部重载（insert/emplace/emplace_hint/erase/extract/merge）、有序查询全家桶（find/count/contains/lower_bound/upper_bound/equal_range 与 C++14 透明查找）、观察器与迭代器失效规则，并附日程冲突检测实战模板。
---

```cpp
#include <set>

template <
    class Key,
    class Compare = std::less<Key>,
    class Alloc   = std::allocator<Key>
>
class set;
```

- **底层结构**：**红黑树**（Red-Black Tree）自平衡二叉搜索树（见 [红黑树深度剖析](/blog/posts/deep-dive-red-black-tree/)），每个元素独立堆分配一个树节点；**元素值即键，存入后全程只读（`const`）**，禁止直接修改。
- **核心复杂度**：查找 / 插入 / 删除严格稳定 **$O(\log n)$** · 中序遍历全有序 $O(n)$ · 取最小/最大值 `*begin()`/`*rbegin()` $O(1)$。
- **迭代器类别**：双向迭代器（支持 `++`、`--`，**不支持 `+ n` 或 `it2 - it1`**）；插入节点永不令其他迭代器失效，删除仅令被删节点失效。
- **一句话选型**：需要**去重 + 实时有序 + 区间/前驱后继查询**（如 `lower_bound`）时首选；只需查重无需有序时优先考虑 [`std::unordered_set`](/blog/posts/cpp-stl-unordered-set-complete-guide/)；允许重复键用 [`std::multiset`](/blog/posts/cpp-stl-multiset-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::set`](https://cplusplus.com/reference/set/set/)，按功能分组汇总全部常用成员与非成员函数。

| 分类         | 函数 / 语法                                     | 返回值                        | 复杂度                    | 一句话说明                                                |
| :----------- | :---------------------------------------------- | :---------------------------- | :------------------------ | :-------------------------------------------------------- |
| **构造赋值** | `set(...)`                                      | —                             | $O(1)$ / $O(n \log n)$    | 默认 / 比较器 / 区间 / 拷贝 / 移动 / 初始化列表构造       |
|              | `operator=`                                     | `set&`                        | $O(n)$ / $O(1)$           | 拷贝 / 移动 / 初始化列表赋值                              |
| **迭代器**   | `begin()` / `end()` / `cbegin()` / `cend()`     | 均为**只读双向迭代器**        | $O(1)$                    | 升序（按 `Compare`）中序遍历；`*begin()` 为最小值         |
|              | `rbegin()` / `rend()` / `crbegin()` / `crend()` | 反向只读双向迭代器            | $O(1)$                    | 降序遍历；`*rbegin()` 为最大值                            |
| **容量查询** | `empty()`                                       | `bool`                        | $O(1)$                    | 是否为空                                                  |
|              | `size()`                                        | `size_type`                   | $O(1)$                    | 元素个数                                                  |
|              | `max_size()`                                    | `size_type`                   | $O(1)$                    | 理论最大容量                                              |
| **修改器**   | `insert(val)`                                   | **`pair<iterator, bool>`**    | $O(\log n)$               | 单元素插入；`second` 表示是否新插成功，`first` 指向该元素 |
|              | `insert(hint, val)`                             | `iterator`                    | 提示准确时摊还 **$O(1)$** | 带位置提示插入（提示指向新元素**紧后继**时最快）          |
|              | `insert(first, last)` / `insert(ilist)`         | `void`                        | $O(k \log(n+k))$          | 批量插入区间或初始化列表，重复键自动忽略                  |
|              | `emplace(args...)`                              | **`pair<iterator, bool>`**    | $O(\log n)$               | 原地构造并插入（C++11）                                   |
|              | `emplace_hint(hint, args...)`                   | `iterator`                    | 提示准确时摊还 **$O(1)$** | 带提示原地构造（C++11）                                   |
|              | `erase(pos)` / `erase(first, last)`             | `iterator`（被删后继）        | 摊还 $O(1)$ / $O(k)$      | 按迭代器删单个或 `[first, last)` 区间                     |
|              | `erase(key)`                                    | **`size_type`**（`0` 或 `1`） | $O(\log n)$               | 按键删除，返回实际删除个数                                |
|              | `clear()`                                       | `void`                        | $O(n)$                    | 释放所有树节点                                            |
|              | `swap(other)`                                   | `void`                        | **$O(1)$**                | 交换红黑树根节点指针与大小                                |
|              | `extract(key)` / `extract(pos)`                 | `node_type`（节点句柄）       | $O(\log n)$ / 摊还 $O(1)$ | **C++17** 零分配摘下节点（可用于原地修改键值后再插回）    |
|              | `merge(source)`                                 | `void`                        | $O(m \log(n+m))$          | **C++17** 零拷贝把 `source` 中不重复节点挂入当前树        |
| **有序查询** | `find(key)`                                     | `iterator` / `const_iterator` | $O(\log n)$               | 查找等价键，找不到返回 `end()`                            |
|              | `count(key)`                                    | `size_type`（仅 `0` 或 `1`）  | $O(\log n)$               | C++20 前常用于判存在                                      |
|              | `contains(key)`                                 | **`bool`**                    | $O(\log n)$               | **C++20** 语义最清晰的判存在接口                          |
|              | `lower_bound(key)`                              | `iterator`                    | $O(\log n)$               | 返回第一个 **`>= key`** 的位置（不存在则 `end()`）        |
|              | `upper_bound(key)`                              | `iterator`                    | $O(\log n)$               | 返回第一个 **`> key`** 的位置（不存在则 `end()`）         |
|              | `equal_range(key)`                              | `pair<iterator, iterator>`    | $O(\log n)$               | 返回 `{lower_bound(key), upper_bound(key)}`               |
| **观察器**   | `key_comp()` / `value_comp()`                   | `key_compare`（两者同类型）   | $O(1)$                    | 返回当前使用的比较器副本                                  |
|              | `get_allocator()`                               | `allocator_type`              | $O(1)$                    | 返回配置器副本                                            |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=`                     | `bool`（C++20 `<=>`）         | $O(n)$                    | 按有序序列逐元素 / 字典序比较                             |
|              | `std::swap(a, b)`                               | `void`                        | $O(1)$                    | 非成员交换                                                |
|              | `std::erase_if(s, pred)`                        | `size_type`（删除数）         | $O(n)$                    | **C++20** 一行按条件删除（比手写循环更安全）              |

---

## 二、构造、自定义比较器与「等价 ≠ 相等」

### 2.1 全部构造方式

- `std::set<int> s1;` —— 默认升序（`std::less<int>`）；
- `std::set<int, std::greater<int>> s2{3, 1, 4, 1};` —— 降序初始化列表去重为 `{4, 3, 1}`；
- `std::set<int> s3(vec.begin(), vec.end());` —— 区间去重排序（若区间已排好序，复杂度可降至线性 **$O(n)$**）；
- 拷贝 / 移动构造，以及带捕获的自定义比较器 `std::set<T, decltype(cmp)> s(cmp);`。

### 2.2 必须记住的核心原则：等价（Equivalence）与严格弱序

`std::set` **从不调用 `operator==`**，完全依据 `Compare` 判定两键是否**等价**：

```cpp
bool equivalent = !comp(a, b) && !comp(b, a);
```

因此自定义比较器必须满足 **严格弱序（Strict Weak Ordering）**——最关键铁律是**相等时必须返回 `false`（绝对不能用 `<=` 或 `>=`）**；若只比较结构体的某一个字段（如 `id`），不同 `name` 但相同 `id` 的两个对象会被判定为重复而被丢弃。

---

## 三、修改器全解（`insert` / `emplace` / `erase` / `extract` / `merge`）

### 3.1 `insert()` 与 `emplace()` 返回值解包

单元素 `insert(val)` / `emplace(args...)` 返回 **`std::pair<iterator, bool>`**：

- `second == true`：插入成功，`first` 指向新节点；
- `second == false`：键已等价存在，**不会覆盖旧值**，`first` 指向已存在的那个节点。

配合 C++17 结构化绑定写起来极其干净：

```cpp
if (auto [it, inserted] = s.emplace(42); inserted) {
    // 确实是新插入的
}
```

> [!TIP]
> **`emplace_hint(hint, ...)` 怎么给提示才能 $O(1)$？** C++11 起，提示迭代器应指向新元素插入后的 **紧后继**（例如从升序数组批量灌入时传 **`s.end()`**），每次插入即从 $O(\log n)$ 降至摊还 **$O(1)$**。

### 3.2 `erase()` 全部重载与遍历中安全删除

- `s.erase(key)`：返回 `size_type`（`0` 或 `1`）；
- `s.erase(it)`：删除单节点，返回**下一个有效迭代器**；
- `s.erase(first, last)`：删除半开区间 `[first, last)`，返回 `last`；
- **C++20 推荐按条件删**：`std::erase_if(s, [](int x) { return x % 2 == 0; });`；
- **C++11–17 遍历中删除标准模板**：`it = s.erase(it);`（切勿在 `erase(it)` 后再 `++it`）。

### 3.3 C++17 `extract()` 与 `merge()`：零堆分配改值与合并

因为 `set` 的元素是只读的，C++17 之前想改元素值只能 `erase` + `insert`（一次释放 + 一次重新 `new`）。C++17 起 `extract()` 直接把节点从树上摘下来交给你**原地改写再插回**，全程零内存分配：

```cpp title="insert/emplace、erase_if、C++17 extract 零分配改值与 merge 速查"
#include <iostream>
#include <set>
#include <string>

int main() {
    std::set<std::string> s{"banana", "apple", "cherry"};

    // 1. insert / emplace 返回 pair<it, bool>
    auto [it1, ok1] = s.emplace("apple");   // ok1 == false
    auto [it2, ok2] = s.emplace("date");    // ok2 == true
    std::cout << "insert apple=" << ok1 << " (" << *it1
              << "), date=" << ok2 << " (" << *it2 << ")\n";

    // 2. C++17 extract：零堆分配原地修改元素值
    if (auto nh = s.extract("banana"); !nh.empty()) {
        nh.value() = "blueberry";           // 节点已脱离树，可安全修改！
        s.insert(std::move(nh));            // O(log n) 挂回，零 new/delete
    }

    // 3. C++17 merge：把 other 中不重复节点直接搬进 s，重复的留在 other
    std::set<std::string> other{"date", "fig"};
    s.merge(other);

    // 4. C++20 std::erase_if 按条件删
    std::erase_if(s, [](const std::string& w) { return w.size() <= 3; });  // 删掉 "fig"

    for (const auto& w : s) std::cout << w << ' ';
    std::cout << "| remaining in other: " << other.size() << '\n';
    return 0;
}
```

---

## 四、有序查询全家桶与 C++14 透明查找

### 4.1 六个查询函数速查

| 函数             | 返回值                     | 语义与说明                                                   |
| :--------------- | :------------------------- | :----------------------------------------------------------- |
| `find(k)`        | `iterator`                 | 精准查等价键，未找到返回 `end()`                             |
| `contains(k)`    | `bool`（C++20）            | 语义最清晰的判存在接口，替代 `find(k) != end()` / `count(k)` |
| `count(k)`       | `0` 或 `1`                 | `set` 键唯一，结果非 0 即 1                                  |
| `lower_bound(k)` | `iterator`                 | 第一个 **`>= k`** 的位置（区间左端点）                       |
| `upper_bound(k)` | `iterator`                 | 第一个 **`> k`** 的位置（区间右开端点）                      |
| `equal_range(k)` | `pair<iterator, iterator>` | `{lower_bound(k), upper_bound(k)}`                           |

> [!WARNING]
> **永远调用成员函数 `s.lower_bound(k)`，绝不要调用泛型算法 `std::lower_bound(s.begin(), s.end(), k)`！**
> `set` 的迭代器是双向迭代器而非随机访问迭代器，`std::lower_bound` 内部调用 `std::advance` 只能一步一步 `++`，时间复杂度从 **$O(\log n)$ 悄悄退化为 $O(n)$**！

### 4.2 C++14 透明比较器 `std::less<>`：消除临时 `std::string` 构造

对 `std::set<std::string>`，调用 `s.find("hello")` 每次都会把字面量隐式构造出一个临时 `std::string`（可能触发堆分配）。把比较器改为 **`std::less<>`**（即 `std::less<void>`，带 `is_transparent` 标记）后，`find` / `contains` / `lower_bound` / `upper_bound` / `equal_range` 全部支持直接用 `std::string_view` 或 `const char*` **零拷贝异构查找**：

```cpp title="范围查询 [L, R]、前驱后继与 C++14 透明异构查找"
#include <iostream>
#include <set>
#include <string>
#include <string_view>

int main() {
    // 1. 范围查询 [20, 50]
    std::set<int> nums{10, 20, 30, 40, 50, 60};
    auto lo = nums.lower_bound(20);  // 指向 20 (>= 20)
    auto hi = nums.upper_bound(50);  // 指向 60 (> 50)
    std::cout << "[20, 50]: ";
    for (auto it = lo; it != hi; ++it) std::cout << *it << ' ';
    std::cout << '\n';

    // 2. 查严格小于 35 的最大元素（前驱）
    auto it = nums.lower_bound(35);
    if (it != nums.begin()) {
        std::cout << "predecessor of 35: " << *std::prev(it) << '\n';  // 30
    }

    // 3. C++14 透明比较器：用 string_view 零堆分配查找
    std::set<std::string, std::less<>> dict{"alpha", "beta", "gamma"};
    std::string_view sv = "beta";
    std::cout << "contains beta: " << dict.contains(sv) << '\n';
    return 0;
}
```

---

## 五、底层红黑树模型与迭代器失效速查

```
                 [30 (B)]  ← root
                /        \
           [20 (R)]      [50 (R)]
           /      \      /      \
      [10 (B)] [25 (B)] [40 (B)] [60 (B)]
        ↑                           ↑
     begin()                    rbegin()   （中序遍历即严格升序）
```

每个节点除存储 `Key` 外，通常含 `parent` / `left` / `right` 三根指针 + 1 字节颜色（64 位下元数据额外占约 **32 字节/节点**）。

| 操作                 | 迭代器失效情况                 | 引用 / 指针失效情况            |
| :------------------- | :----------------------------- | :----------------------------- |
| `insert` / `emplace` | **全部保持有效**               | **全部保持有效**               |
| `erase`              | **仅被删节点失效**，其余全有效 | **仅被删节点失效**，其余全有效 |
| `extract`            | 被摘节点迭代器失效             | 指向该元素的引用/指针仍有效    |
| `swap` / `merge`     | 指向元素的迭代器仍有效         | 全部保持有效                   |
| `clear`              | 全部失效（除 `end()`）         | 全部失效                       |

---

## 六、高频实战：日程区间冲突检测（`lower_bound` 查前驱后继）

半开区间 `[start, end)` 按左端点存入 `std::set`：插入新日程前只需用 `lower_bound` 找到紧邻的**后继区间**和**前驱区间**，两次比较即可在 **$O(\log n)$** 内判定是否冲突：

```cpp title="O(log n) 日程区间冲突检测器"
#include <iostream>
#include <iterator>
#include <set>
#include <utility>

class Calendar {
public:
    bool book(int start, int end) {
        if (start >= end) return false;
        auto next = events_.lower_bound({start, end});
        // 1. 检查后继区间是否与新区间重叠
        if (next != events_.end() && next->first < end) return false;
        // 2. 检查前驱区间是否与新区间重叠
        if (next != events_.begin() && std::prev(next)->second > start) return false;
        events_.emplace_hint(next, start, end);  // 利用现成位置提示 O(1) 插入
        return true;
    }

private:
    std::set<std::pair<int, int>> events_;
};

int main() {
    Calendar cal;
    std::cout << cal.book(10, 20) << ' '   // 1
              << cal.book(15, 25) << ' '   // 0（与 [10,20) 冲突）
              << cal.book(20, 30) << '\n'; // 1（半开区间相接不冲突）
    return 0;
}
```

---

## 七、高频避坑与现代 C++（C++14–23）速览

| 坑点 / 演进                     | 说明与正确做法                                                                                                         |
| :------------------------------ | :--------------------------------------------------------------------------------------------------------------------- |
| **试图改 `*it` 的值**           | `set::iterator` 解引用是 `const Key&`；需要改值用 C++17 `extract()`                                                    |
| **调 `std::lower_bound(s...)`** | 双向迭代器导致 **$O(n)$ 退化**；务必调成员函数 `s.lower_bound(k)`                                                      |
| **比较器写成 `<=` 或 `>=`**     | 违反严格弱序引发 UB / 死循环；严格只用 `<` 或 `>`                                                                      |
| **只存静态数据无需动态增删**    | `std::vector` 排一次序 + `std::binary_search` 内存更省、缓存快数倍                                                     |
| **C++14 / 17 / 20 / 23 演进**   | C++14 透明比较器；C++17 `extract`/`merge`；C++20 `contains`/`std::erase_if`；C++23 `std::flat_set`（连续数组有序集合） |

---

## 参考资料

1. [cplusplus.com — `std::set` 官方参考文档](https://cplusplus.com/reference/set/set/)
2. [cplusplus.com — `std::set::insert` 参考](https://cplusplus.com/reference/set/set/insert/)
3. [cplusplus.com — `std::set::lower_bound` 参考](https://cplusplus.com/reference/set/set/lower_bound/)
4. 本专栏关联篇：[红黑树深度剖析](/blog/posts/deep-dive-red-black-tree/)、[std::multiset 速查手册](/blog/posts/cpp-stl-multiset-complete-guide/)、[std::unordered_set 速查手册](/blog/posts/cpp-stl-unordered-set-complete-guide/)
