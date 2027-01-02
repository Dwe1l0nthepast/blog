---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:06:15Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::unordered_multiset 速查与实战手册：全量成员函数、聚簇桶、单删全删与计数表权衡"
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
description: 面向日常查阅与实战的 std::unordered_multiset 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，重点梳理与 unordered_set 的 5 处关键接口差异（insert 返回 iterator、erase(key) 全删 vs erase(it) 单删、count 的 O(m) 复杂度、equal_range 同键聚簇遍历、extract/merge 行为），并对比 unordered_map<K, size_t> 计数表的选型边界。
---

```cpp
#include <unordered_set>

template <
    class Key,
    class Hash  = std::hash<Key>,
    class Pred  = std::equal_to<Key>,
    class Alloc = std::allocator<Key>
>
class unordered_multiset;
```

- **底层结构**：与 [`std::unordered_set`](/blog/posts/cpp-stl-unordered-set-complete-guide/) 共用头文件 `<unordered_set>` 的**拉链法哈希表**，**允许重复元素共存**；标准保证**等价元素在桶内彼此紧邻聚簇存放**，元素存入后全程只读（`const`）。
- **核心复杂度**：插入 / 迭代器单删 / `find` / `contains` 均摊 **$O(1)$** · `count(k)` / `erase(k)` 均摊 **$O(m)$**（$m$ 为该键的重复副本数）。
- **迭代器类别**：只读前向迭代器（无 `--`、无 `rbegin()`/`rend()`）；提供桶内局部迭代器 `begin(n)`/`end(n)`。
- **一句话选型**：只需**按主键快速聚合带不同附属载荷的重复对象**且无需有序时选用；如果元素只是纯数值/纯字符串且重复很多，优先用 **`std::unordered_map<Key, std::size_t>`** 计数表，省去大量重复节点内存！

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::unordered_multiset`](https://cplusplus.com/reference/unordered_set/unordered_multiset/)，标粗处为与 `std::unordered_set` 的关键语义与返回值差异。

| 分类         | 函数 / 语法                                              | 返回值                        | 平均复杂度           | 一句话说明                                                    |
| :----------- | :------------------------------------------------------- | :---------------------------- | :------------------- | :------------------------------------------------------------ |
| **构造赋值** | `unordered_multiset(...)` / `operator=`                  | — / `unordered_multiset&`     | $O(1)$ / $O(n)$      | 保留全部重复元素                                              |
| **迭代器**   | `begin`/`end`/`cbegin`/`cend`                            | 只读前向迭代器                | $O(1)$               | 全表遍历；等价元素相邻聚簇（无反向迭代器）                    |
|              | `begin(n)`/`end(n)`/`cbegin(n)`/`cend(n)`                | `local_iterator`（只读）      | $O(1)$               | 遍历第 `n` 号桶冲突链                                         |
| **容量查询** | `empty()` / `size()` / `max_size()`                      | `bool` / `size_type`          | $O(1)$               | `size()` 包含全部重复副本                                     |
| **修改器**   | **`insert(val)`** / **`emplace(args...)`**               | **`iterator`**（非 `pair`！） | 均摊 $O(1)$          | **永远成功**，直接返回新元素迭代器                            |
|              | `insert(hint, val)` / `emplace_hint(h, ...)`             | `iterator`                    | 均摊 $O(1)$          | 带提示插入                                                    |
|              | `insert(first, last)` / `insert(ilist)`                  | `void`                        | 均摊 $O(k)$          | 批量插入，保留全部重复                                        |
|              | **`erase(key)`**                                         | **`size_type`**（删掉总数）   | **均摊 $O(m)$**      | **⚠️ 删除该键的全部重复副本！**                               |
|              | **`erase(pos)`** / `erase(first, last)`                  | `iterator`（被删后继）        | 均摊 $O(1)$ / $O(k)$ | **按迭代器只删 1 个副本**（单删必用此重载）                   |
|              | `clear()` / `swap(other)`                                | `void`                        | $O(n)$ / $O(1)$      | 清空 / 交换表头                                               |
|              | **`extract(key)`** / `extract(pos)`                      | `node_type`                   | 均摊 $O(1)$          | **C++17** 按键仅摘下 **1 个** 副本（不是全部）                |
|              | **`merge(source)`**                                      | `void`                        | 均摊 $O(m)$          | **C++17** 零分配**全部吸干** `source`（含重复项）             |
| **哈希查询** | `find(key)`                                              | `iterator`                    | 均摊 $O(1)$          | 返回任意一个匹配元素（未找到返 `end()`）                      |
|              | **`count(key)`**                                         | `size_type`                   | **均摊 $O(m)$**      | 统计匹配副本数（**勿用来判存在**，大量重复会退化！）          |
|              | **`contains(key)`**                                      | **`bool`**                    | **均摊 $O(1)$**      | **C++20** 判存在首选（遇到首个匹配即停，不数全量副本）        |
|              | **`equal_range(key)`**                                   | `pair<iterator, iterator>`    | 均摊 $O(1)$          | 一次取出该键全部紧邻聚簇副本的半开区间 `[lo, hi)`             |
| **桶与策略** | `bucket_count`/`max_bucket_count`/`bucket_size`/`bucket` | `size_type`                   | $O(1)$ / $O(k)$      | 查询桶数量、指定桶长度与键所在桶号                            |
|              | `load_factor`/`max_load_factor`/`rehash`/`reserve`       | `float` / `void`              | $O(1)$ / $O(n)$      | 监控负载因子、按元素数 `reserve(n)` 或按桶数 `rehash(b)` 扩容 |
| **观察器**   | `hash_function()` / `key_eq()` / `get_allocator()`       | 哈希 / 判等 / 配置器          | $O(1)$               | 观察器与配置器                                                |
| **非成员**   | `==` `!=` / `std::swap` / `std::erase_if`                | `bool` / `void` / `size_type` | $O(n)$ / $O(1)$      | 比较各等价键及其重数是否完全一致 / 交换 / C++20 按条件删      |

---

## 二、与 `std::unordered_set` 的 5 大核心差异（速查）

1. **`insert` / `emplace` 直接返回 `iterator`**：不会失败，不返回 `pair<it, bool>`；
2. **`erase(key)` 全删 vs `erase(it)` 单删**：只想删除 1 个副本必须先 `auto it = ums.find(k);` 确认 `it != ums.end()` 后再 `ums.erase(it);`；
3. **`count(key)` 耗时 $O(m)$**：当同一元素重复数万次时，用 `ums.count(k)` 判存在很慢；C++20 一律用 `ums.contains(k)`（C++11–17 用 `ums.find(k) != ums.end()`）；
4. **`equal_range(key)` 利用同键聚簇**：因为标准要求等价元素在桶链中相邻存放，`for (auto [it, end] = ums.equal_range(k); it != end; ++it)` 可一次性无遗漏遍历全部副本；
5. **C++17 `extract` / `merge`**：`extract(key)` 只摘 1 个副本；`merge(src)` 把源容器（`unordered_set` 或 `unordered_multiset`）节点**全部零分配吸干**。

```cpp title="std::unordered_multiset 单删、全删、equal_range 与 extract/merge 速查"
#include <iostream>
#include <unordered_set>

int main() {
    std::unordered_multiset<int> ums{10, 20, 20, 20, 30};
    ums.reserve(16);

    // 1. insert 直接返回 iterator
    auto it_new = ums.insert(20);  // 现有 4 个 20
    std::cout << "inserted=" << *it_new << ", count(20)=" << ums.count(20) << '\n';

    // 2. 精准单删 1 个 20（判 end 防 UB）
    if (auto it = ums.find(20); it != ums.end()) {
        ums.erase(it);  // 剩余 3 个 20
    }

    // 3. equal_range 遍历全部 20
    auto [lo, hi] = ums.equal_range(20);
    std::cout << "20s: ";
    for (auto it = lo; it != hi; ++it) std::cout << *it << ' ';
    std::cout << '\n';

    // 4. extract(key) 仅摘 1 个；merge 全部吸干
    if (auto nh = ums.extract(20); !nh.empty()) {
        nh.value() = 25;
        ums.insert(std::move(nh));  // 剩 2 个 20，多 1 个 25
    }
    std::unordered_multiset<int> other{20, 40};
    ums.merge(other);  // other 全部搬入 ums，变为 empty

    // 5. erase(key) 全删所有 20
    std::size_t removed = ums.erase(20);
    std::cout << "erased all 20s=" << removed
              << ", other.empty=" << other.empty()
              << ", contains(25)=" << ums.contains(25) << '\n';
    return 0;
}
```

---

## 三、选型权衡：`unordered_multiset<T>` vs `unordered_map<T, size_t>`

| 场景                                         | 推荐方案                                                          | 原因                                                              |
| :------------------------------------------- | :---------------------------------------------------------------- | :---------------------------------------------------------------- |
| 纯值频次统计、词频、带重复数组交集           | **`std::unordered_map<T, std::size_t>`**                          | 同值只占 1 个节点，内存和冲突链长度比 `unordered_multiset` 小得多 |
| 对象**按某字段判等**，但**其他载荷字段不同** | **`std::unordered_multiset<Obj, H, Eq>`** 或 `unordered_multimap` | 计数器无法保留每个同键对象各自携带的不同载荷字段                  |
| 需要有序遍历或 `lower_bound`                 | [`std::multiset`](/blog/posts/cpp-stl-multiset-complete-guide/)   | 哈希表不支持范围查询与排序                                        |

---

## 四、高频实战：按主键哈希聚簇带载荷的重复记录

假设日志记录按 `user_id` 判等价，但每条记录携带不同的 `action` 载荷——这正是 `unordered_map<int, size_t>` 无法替代、而 `unordered_multiset` 配合 `equal_range()` 极度顺手的典型场景：

```cpp title="std::unordered_multiset 按主键聚簇不同载荷记录"
#include <cstddef>
#include <functional>
#include <iostream>
#include <string>
#include <unordered_set>

struct Event {
    int user_id;
    std::string action;
};

struct EventKeyHash {
    std::size_t operator()(const Event& e) const noexcept {
        return std::hash<int>{}(e.user_id);
    }
};

struct EventKeyEqual {
    bool operator()(const Event& a, const Event& b) const noexcept {
        return a.user_id == b.user_id;
    }
};

int main() {
    std::unordered_multiset<Event, EventKeyHash, EventKeyEqual> log;
    log.reserve(16);
    log.emplace(Event{101, "login"});
    log.emplace(Event{202, "view"});
    log.emplace(Event{101, "purchase"});
    log.emplace(Event{101, "logout"});

    auto [lo, hi] = log.equal_range(Event{101, ""});
    std::cout << "user 101 events: ";
    for (auto it = lo; it != hi; ++it) std::cout << it->action << ' ';
    std::cout << '\n';
    return 0;
}
```

---

## 五、高频避坑速查

| 坑点                               | 正确做法                                                          |
| :--------------------------------- | :---------------------------------------------------------------- |
| **误调 `ums.erase(k)` 想删一个**   | 先 `auto it = ums.find(k); if (it != ums.end()) ums.erase(it);`   |
| **用 `ums.count(k)` 判存在**       | 重复多时耗时 $O(m)$；改用 `ums.contains(k)` 或 `find(k) != end()` |
| **重复量巨大仍硬存百万个重复节点** | 纯计数场景改用 `std::unordered_map<Key, std::size_t>` 内存降百倍  |
| **批量导入前忘记预分配**           | 先调 `ums.reserve(N)`，消除中途多次 Rehash 与迭代器失效           |

---

## 参考资料

1. [cplusplus.com — `std::unordered_multiset` 官方参考文档](https://cplusplus.com/reference/unordered_set/unordered_multiset/)
2. [cplusplus.com — `std::unordered_multiset::erase` 参考](https://cplusplus.com/reference/unordered_set/unordered_multiset/erase/)
3. [cplusplus.com — `std::unordered_multiset::equal_range` 参考](https://cplusplus.com/reference/unordered_set/unordered_multiset/equal_range/)
4. 本专栏关联篇：[std::unordered_set 速查手册](/blog/posts/cpp-stl-unordered-set-complete-guide/)、[std::multiset 速查手册](/blog/posts/cpp-stl-multiset-complete-guide/)、[std::unordered_map 速查手册](/blog/posts/cpp-stl-unordered-map-complete-guide/)
