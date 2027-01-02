---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:06:15Z
title: "C++ STL std::unordered_multiset 完全教程：同键聚簇哈希桶、单删与全删陷阱、equal_range 及与计数哈希表的选型权衡"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 哈希表
  - 关联容器
  - 现代 C++
series:
  name: C++
  group: STL 无序关联容器
  groupOrder: 6
  order: 2
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透允许重复键的哈希无序集合 std::unordered_multiset：从同键聚簇桶结构与与 unordered_set 的 5 处核心差异讲起，系统梳理单删 erase(it) vs 全删 erase(key)、count 的 O(m) 性能陷阱、equal_range 全副本检索与 C++17 extract/merge，并通过带重复交集与带载荷结构体分组实战厘清它与 unordered_map 计数表的本质边界。
---

在上一篇 [`std::unordered_set` 完全教程](/blog/posts/cpp-stl-unordered-set-complete-guide/) 中，我们掌握了基于拉链哈希表的无序唯一集合。如果在保持平均 $O(1)$ 哈希查找的同时**允许重复元素共存**，那么同一头文件 `<unordered_set>` 中的 **`std::unordered_multiset`**（**无序多重集合**）就是它的对偶兄弟。

对照 [cplusplus.com 的 `std::unordered_multiset` 参考文档](https://cplusplus.com/reference/unordered_set/unordered_multiset/)，它的底层同样是拉链法哈希表、前向只读迭代器（元素不可原地修改），且标准明确承诺：**所有等价的重复元素会被聚簇存放在同一个桶内并紧挨相邻**，从而让 `equal_range(k)` 能够一次性遍历全部副本。

选型之前，先用一张表把 **`std::unordered_multiset`**、[`std::unordered_set`](/blog/posts/cpp-stl-unordered-set-complete-guide/)、[`std::multiset`](/blog/posts/cpp-stl-multiset-complete-guide/) 和 **`std::unordered_map<T, size_t>`（哈希计数表）** 彻底区分清楚：

| 对比维度                | **`std::unordered_multiset<T>`**       | `std::unordered_set<T>` | [`std::multiset<T>`](/blog/posts/cpp-stl-multiset-complete-guide/) | `std::unordered_map<T, size_t>` |
| :---------------------- | :------------------------------------- | :---------------------- | :----------------------------------------------------------------- | :------------------------------ |
| **底层结构**            | **拉链法哈希表（同键聚簇）**           | 拉链法哈希表            | 红黑树                                                             | 拉链法哈希表                    |
| **允许重复元素**        | ✅ **允许**                            | ❌ 严格唯一             | ✅ 允许                                                            | 通过 `value` 存重复次数         |
| **是否有序**            | ❌ 无序                                | ❌ 无序                 | ✅ 严格有序（支持范围查）                                          | ❌ 无序                         |
| **`insert` 返回值**     | **直接返回 `iterator`**                | `pair<iterator, bool>`  | 直接返回 `iterator`                                                | `pair<iterator, bool>`          |
| **`erase(key)` 语义**   | **删光全部等价副本**                   | 最多删 1 个             | 删光全部等价副本                                                   | 删除整条计数记录                |
| **`count(key)` 复杂度** | **平均 $O(m)$**（$m$ 为匹配副本数）    | 平均 $O(1)$             | $O(\log n + m)$                                                    | 平均 **$O(1)$**（直接读计数）   |
| **高重复标量内存效率**  | 差（每个副本占独立节点且挤在同一桶！） | —                       | 差                                                                 | **极佳（同值仅占 1 个节点）**   |
| **同键带不同附带载荷**  | ✅ **天然支持（保留每个完整对象）**    | ❌ 会去重丢弃           | ✅ 支持                                                            | ❌ 单个计数无法保存不同载荷     |

## Table of contents

---

## 一、类模板声明、同键聚簇布局与 `unordered_set` 的 5 处差异

### 1.1 类模板声明

注意它**没有独立的头文件**，与 `std::unordered_set` 共享 `<unordered_set>`：

```cpp
#include <functional>
#include <unordered_set>

template <
    class Key,                        // key_type / value_type
    class Hash = std::hash<Key>,      // hasher
    class Pred = std::equal_to<Key>,  // key_equal
    class Alloc = std::allocator<Key> // allocator_type
>
class unordered_multiset;
```

成员类型与 `std::unordered_set` 完全相同（15 个标准别名含 `hasher`、`key_equal`、`local_iterator` + C++17 `node_type`）；所有迭代器均为指向 `const Key` 的前向迭代器（无 `--`、无 `rbegin`/`rend`）。

### 1.2 同键聚簇（Adjacent Grouping）机制

即使两个不同的键碰巧哈希碰撞落进了同一个桶，标准库依然会确保**所有相等的键在链表里紧挨在一起**：

```text
Bucket #3 冲突链示意：
[ "pig" ] -> [ "pig" ] -> [ "pig" ] -> [ "fox" ] -> null
  ^                                      ^
  |                                      |
lo (equal_range("pig").first)          hi (equal_range("pig").second)
```

这直接解释了 `std::unordered_multiset` 相比 `std::unordered_set` 的 **5 处核心行为变化**：

1. `insert` / `emplace` **直接返回 `iterator`**（插入永不失败，不再返回 `pair<iterator, bool>`）；
2. `erase(key)` 会删除所有等于 `key` 的节点；**只删 1 个副本必须先 `find(key)` 再传迭代器 `erase(it)`**；
3. `count(key)` 必须扫完该键的整段聚簇节点，平均复杂度为 **$O(m)$**（判存在请改用 C++20 **`contains(key)`** 或 `find(key) != end()`）；
4. `equal_range(key)` 成为核心检索接口（返回 `[lo, hi)` 框出全部等价副本，未找到时返回 `{end(), end()}`）；
5. C++17 **`extract(key)`** 只抽离 **1 个**匹配节点，而 **`merge()`** 会把另一集合的 **全部节点**（含重复项）零拷贝迁入！

---

## 二、全量 API 速查与核心操作实测

| 分类     | 成员函数                                                                                                         | 平均复杂度      | 说明                                                    |
| :------- | :--------------------------------------------------------------------------------------------------------------- | :-------------- | :------------------------------------------------------ |
| 构造     | `(constructor)` / `operator=`                                                                                    | $O(n)$          | 保留全部重复项（支持初始桶数、初始化列表与 C++17 CTAD） |
| 容量     | `empty()`、`size()`、`max_size()`                                                                                | $O(1)$          | `size()` 为包含所有重复副本的总元素个数                 |
| 迭代器   | `begin()`/`end()`、`cbegin()`/`cend()`（含桶重载 `begin(i)`）                                                    | $O(1)$          | 前向只读迭代器                                          |
| 查找     | `find(k)` / C++20 **`contains(k)`**                                                                              | **$O(1)$**      | `find` 返回任意一个匹配副本；判存在首选 `contains(k)`   |
| 查找     | `count(k)` / **`equal_range(k)`**                                                                                | **$O(m)$**      | `equal_range` 返回全部等价元素的 `[lo, hi)` 区间        |
| 修改     | `insert(...)`、`emplace(...)`、`emplace_hint(...)`                                                               | **$O(1)$**      | 直接返回新元素 `iterator`                               |
| 修改     | `erase(pos)` / **`erase(key)`** / `erase(first, last)`                                                           | $O(1)$ / $O(m)$ | 单删用 `erase(pos)`；按值 `erase(key)` 全删             |
| 修改     | `clear()`、`swap(other)`、C++17 `extract()` / `merge()`                                                          | $O(n)$ / $O(1)$ | `extract(k)` 只摘 1 个；`merge` 全量迁移                |
| 桶与策略 | `bucket_count()`、`bucket_size(i)`、`bucket(k)`、`load_factor()`、`max_load_factor()`、`rehash(n)`、`reserve(n)` | $O(1)$ / $O(n)$ | 插入前优先 `reserve(N)` 防中途反复 rehash               |
| 观察器   | `hash_function()`、`key_eq()`、`get_allocator()`                                                                 | $O(1)$          | 获取哈希器、相等谓词与配置器                            |

```cpp title="std::unordered_multiset 核心操作：equal_range、单删 vs 全删与 C++17 extract/merge"
#include <iostream>
#include <iterator>
#include <string>
#include <unordered_set>

int main() {
    std::unordered_multiset<std::string> farm;
    farm.reserve(10);
    farm.insert({"cow", "pig", "pig", "chicken", "pig", "cow"});

    // 1. equal_range：遍历某个键的全部聚簇副本
    auto [lo, hi] = farm.equal_range("pig");
    std::cout << "pigs (" << std::distance(lo, hi) << "): ";
    for (auto it = lo; it != hi; ++it) std::cout << *it << ' ';
    std::cout << '\n';

    // 2. ✅ 只删【一个】"pig"：find + erase(iterator)
    if (auto it = farm.find("pig"); it != farm.end()) {
        farm.erase(it);
    }
    std::cout << "after erasing ONE pig, count(\"pig\") = " << farm.count("pig") << '\n';

    // 3. ⚠️ 按键 erase("pig") 会删光全部剩余的 "pig"
    auto removed = farm.erase("pig");
    std::cout << "erase(\"pig\") removed = " << removed
              << ", contains(\"pig\")? " << std::boolalpha << farm.contains("pig") << '\n';

    // 4. C++17 extract(key)：只摘下【一个】"cow" 零分配改键为 "sheep"
    if (auto nh = farm.extract("cow"); !nh.empty()) {
        nh.value() = "sheep";
        farm.insert(std::move(nh));
    }
    std::cout << "cows left = " << farm.count("cow")
              << ", sheeps = " << farm.count("sheep") << '\n';

    // 5. C++17 零分配去重：直接 merge 进 std::unordered_set（不重复的移走，重复的留在原地）
    std::unordered_set<std::string> unique_animals;
    unique_animals.merge(farm);
    std::cout << "unique count = " << unique_animals.size()
              << ", duplicates left in farm = " << farm.size() << '\n';
    return 0;
}
```

---

## 三、两大经典实战：带重复交集 + 带载荷结构体分组（何时它不可替代？）

### 3.1 算法实战：平均 $O(n + m)$ 求两数组带重复交集

给定两个可能含重复元素的数组，求出它们的交集（每个元素出现的次数等于它在两数组中出现次数的较小值）。把较短数组放进 `std::unordered_multiset`，再扫较长数组逐个匹配并**单副本 `erase(it)`**：

### 3.2 工程关键辨析：什么时候不能用 `std::unordered_map<T, size_t>` 替代它？

如果元素只是纯 `int` 或纯 `std::string` 且重复极多，**`std::unordered_map<T, std::size_t>`（频率表）永远比 `std::unordered_multiset<T>` 更省内存、也避免单桶长链**。

但一旦元素是**按主键哈希判等、同时携带不同附带数据（Payload）的对象**（例如按 `tag` 归类的一批不同 `Event` 对象），计数表压根存不下每个实例独有的载荷——这时 **`std::unordered_multiset`**（或者 `std::unordered_multimap`）才真正展现其不可替代的价值！

```cpp title="实战 1：两数组带重复交集 + 实战 2：按主键哈希的带载荷对象多重集"
#include <cassert>
#include <iostream>
#include <string>
#include <unordered_set>
#include <vector>

// 实战 1：平均 O(n + m) 求两数组带重复元素的交集
std::vector<int> intersect_with_duplicates(const std::vector<int>& a,
                                           const std::vector<int>& b) {
    if (a.size() > b.size()) return intersect_with_duplicates(b, a);

    std::unordered_multiset<int> bag;
    bag.reserve(a.size());
    bag.insert(a.begin(), a.end());

    std::vector<int> res;
    for (int x : b) {
        if (auto it = bag.find(x); it != bag.end()) {
            res.push_back(x);
            bag.erase(it); // ✅ 只消掉 1 个副本！
        }
    }
    return res;
}

// 实战 2：带独立载荷的对象——仅按 tag 哈希和判等，不能被简单计数表替代
struct Alert {
    std::string tag;
    std::string message; // 同 tag 的不同告警携带不同消息！
};

struct AlertHash {
    std::size_t operator()(const Alert& a) const noexcept {
        return std::hash<std::string>{}(a.tag);
    }
};

struct AlertEq {
    bool operator()(const Alert& a, const Alert& b) const noexcept {
        return a.tag == b.tag;
    }
};

int main() {
    auto inter = intersect_with_duplicates({4, 9, 5, 9}, {9, 4, 9, 8, 4});
    assert(inter.size() == 3); // 包含一个 4 和两个 9
    std::cout << "intersection size = " << inter.size() << '\n';

    std::unordered_multiset<Alert, AlertHash, AlertEq> alerts;
    alerts.insert({"disk", "sda1 90% full"});
    alerts.insert({"net",  "eth0 packet drop"});
    alerts.insert({"disk", "nvme0 temp high"});

    auto [lo, hi] = alerts.equal_range(Alert{"disk", ""});
    std::cout << "disk alerts:\n";
    for (auto it = lo; it != hi; ++it) {
        std::cout << "  - " << it->message << '\n';
    }
    return 0;
}
```

---

## 四、实战高频避坑清单与现代 C++ 演进速查

### 4.1 使用 `std::unordered_multiset` 最容易踩的 4 个高频坑

1. **想删 1 个元素却写了 `ums.erase(val)`**：把所有副本一次性清零！务必先 `find(val)` 再判非 `end()` 后调 `erase(it)`。
2. **用 `ums.count(val) > 0` 判断存在性**：当某个键有 $m$ 个副本时耗时 $O(m)$；判存在一律改用 **C++20 `ums.contains(val)`** 或 **`ums.find(val) != ums.end()`**（平均 $O(1)$）。
3. **对高重复标量盲用 `std::unordered_multiset`，导致单桶长链与内存浪费**：
   同一键的 10 万个副本必然全部挤在同一条桶链里，既消耗几 MB 节点内存，又让 `count` / `erase(key)` / `operator==` 严重变慢！纯标量高重复计数场景果断改用 **`std::unordered_map<T, std::size_t>`**。
4. **对无序容器随意使用 `ums.erase(it1, it2)` 删区间**：
   只有当 `[it1, it2)` 来自 **`equal_range(k)`** 时范围删除才有确定含义；任意两个无序迭代器之间夹着哪些元素完全不可预测！同时牢记 rehash 会使所有迭代器失效（但已有元素的指针与引用依然有效）。

### 4.2 现代 C++（C++11 ~ C++23）演进速查

| 标准版本  | 新增特性                                               | 实用价值                                                          |
| :-------- | :----------------------------------------------------- | :---------------------------------------------------------------- |
| **C++11** | 引入 `<unordered_set>` 中的 `std::unordered_multiset`  | 补齐平均 $O(1)$ 无序多重集合                                      |
| **C++17** | CTAD、`extract()`（单副本抽离）、`merge()`（全量迁移） | 零堆分配单节点改键；`merge` 进 `unordered_set` 一行零拷贝去重     |
| **C++20** | **`contains()`**、透明哈希异构查找、`std::erase_if()`  | 彻底替代 $O(m)$ `count() > 0` 判存在；支持 `string_view` 零分配查 |
| **C++23** | `insert_range(rg)`、`std::from_range` 构造             | 直接从 Ranges 视图批量建表或插入                                  |

---

### 参考资料

- [cplusplus.com — `std::unordered_multiset` Class Template Reference](https://cplusplus.com/reference/unordered_set/unordered_multiset/)
- [cplusplus.com — `std::unordered_multiset::erase` Reference](https://cplusplus.com/reference/unordered_set/unordered_multiset/erase/)
- [cplusplus.com — `std::unordered_multiset::equal_range` Reference](https://cplusplus.com/reference/unordered_set/unordered_multiset/equal_range/)
- [cplusplus.com — `std::unordered_multiset::count` Reference](https://cplusplus.com/reference/unordered_set/unordered_multiset/count/)
