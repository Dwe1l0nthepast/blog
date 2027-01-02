---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:07:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::unordered_multimap 速查与实战手册：全量成员函数、事件总线与无序容器总览"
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
  order: 4
description: 面向日常查阅与实战的 std::unordered_multimap 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表（含桶接口与哈希策略），梳理与 unordered_map/multimap/unordered_map<K, vector<V>> 的选型权衡、equal_range 检索与精准单删技巧，并附轻量级发布-订阅事件总线实战及 STL 四大无序关联容器终极对照表。
---

```cpp
#include <unordered_map>

template <
    class Key,
    class T,
    class Hash  = std::hash<Key>,
    class Pred  = std::equal_to<Key>,
    class Alloc = std::allocator<std::pair<const Key, T>>
>
class unordered_multimap;
```

- **底层结构**：与 [`std::unordered_map`](/blog/posts/cpp-stl-unordered-map-complete-guide/) 共用头文件 `<unordered_map>` 的**拉链法哈希表**，存储 `std::pair<const Key, T>`，**允许一个键映射多个值**，且标准保证**同键条目在桶内相邻聚簇存放**。
- **核心复杂度**：插入 / 迭代器单删 / `find` / `contains` / `equal_range` 均摊 **$O(1)$** · `count(k)` / `erase(k)` 均摊 **$O(m)$**（$m$ 为该键的条目数）。
- **迭代器类别**：前向迭代器（无 `--`、无 `rbegin()`/`rend()`）；Rehash 使迭代器失效但元素引用/指针仍有效。
- **一句话选型**：需要**无序均摊 $O(1)$ 一对多映射**（如主题订阅表、哈希倒排索引、多值 HTTP Header）时使用；若同键下值列表频繁顺序批量读取，改用 `std::unordered_map<Key, std::vector<T>>` 缓存更友好。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::unordered_multimap`](https://cplusplus.com/reference/unordered_map/unordered_multimap/)，标粗处为与 `std::unordered_map` 的关键接口差异。

| 分类         | 函数 / 语法                                              | 返回值                             | 平均复杂度           | 一句话说明                                                            |
| :----------- | :------------------------------------------------------- | :--------------------------------- | :------------------- | :-------------------------------------------------------------------- |
| **构造赋值** | `unordered_multimap(...)` / `operator=`                  | — / `unordered_multimap&`          | $O(1)$ / $O(n)$      | 保留全部重复键值对                                                    |
| **元素访问** | **`operator[]` / `at()`**                                | **❌ 刻意不提供**                  | —                    | 一键多值存在语义歧义                                                  |
| **迭代器**   | `begin`/`end`/`cbegin`/`cend`                            | 前向迭代器（`pair<const Key, T>`） | $O(1)$               | 全表遍历；同键条目相邻聚簇（无 `rbegin`/`rend`）                      |
|              | `begin(n)`/`end(n)`/`cbegin(n)`/`cend(n)`                | `local_iterator`                   | $O(1)$               | 遍历第 `n` 号桶冲突链                                                 |
| **容量查询** | `empty()` / `size()` / `max_size()`                      | `bool` / `size_type`               | $O(1)$               | `size()` 为全部键值对总条数                                           |
| **修改器**   | **`insert({k, v})`** / **`emplace(k, v)`**               | **`iterator`**（非 `pair`！）      | 均摊 $O(1)$          | **永远成功**，直接返新条目迭代器；无 `try_emplace`/`insert_or_assign` |
|              | `insert(hint, kv)` / `emplace_hint(h, ...)`              | `iterator`                         | 均摊 $O(1)$          | 带提示插入                                                            |
|              | `insert(first, last)` / `insert(ilist)`                  | `void`                             | 均摊 $O(k)$          | 批量插入全部条目                                                      |
|              | **`erase(key)`**                                         | **`size_type`**（删掉条数）        | **均摊 $O(m)$**      | **⚠️ 删除该键下的全部条目！**                                         |
|              | **`erase(pos)`** / `erase(first, last)`                  | `iterator`（被删后继）             | 均摊 $O(1)$ / $O(k)$ | **按迭代器只删 1 条**（单删必用此重载）                               |
|              | `clear()` / `swap(other)`                                | `void`                             | $O(n)$ / $O(1)$      | 清空 / 交换表头                                                       |
|              | **`extract(key)`** / `extract(pos)`                      | `node_type`                        | 均摊 $O(1)$          | **C++17** 按键仅摘 1 条；改 `nh.key()` 后零分配插回                   |
|              | **`merge(source)`**                                      | `void`                             | 均摊 $O(m)$          | **C++17** 零分配**全部吸干** `source`（可来自 `unordered_map`）       |
| **哈希查询** | `find(k)`                                                | `iterator`                         | 均摊 $O(1)$          | 返回匹配 `k` 的任意一条（未找到返 `end()`）                           |
|              | `count(k)` / **`contains(k)`**                           | `size_type` / `bool`（C++20）      | $O(m)$ / **$O(1)$**  | 统计条数 / **判存在一律用 `contains(k)` 或 `find != end`**            |
|              | **`equal_range(k)`**                                     | `pair<iterator, iterator>`         | 均摊 $O(1)$          | **主力查询接口**：返回该键全部聚簇条目的 `[lo, hi)`                   |
| **桶与策略** | `bucket_count`/`max_bucket_count`/`bucket_size`/`bucket` | `size_type`                        | $O(1)$ / $O(k)$      | 桶状态查询                                                            |
|              | `load_factor`/`max_load_factor`/`rehash`/`reserve`       | `float` / `void`                   | $O(1)$ / $O(n)$      | 负载因子监控与按元素数 `reserve(N)` 预分配                            |
| **观察器**   | `hash_function()` / `key_eq()` / `get_allocator()`       | 哈希 / 判等 / 配置器               | $O(1)$               | 观察器与配置器                                                        |
| **非成员**   | `==` `!=` / `std::swap` / `std::erase_if`                | `bool` / `void` / `size_type`      | $O(n)$ / $O(1)$      | 无序多重映射判等（无 `<` 比较）/ 交换 / C++20 按条件删                |

---

## 二、常用操作与与 `unordered_map<K, vector<V>>` 选型权衡

### 2.1 一键多值检索与精准单删

- **批量读取某键下全部值**：`auto [lo, hi] = umm.equal_range(k);`；
- **精准删除某键下满足条件的单条记录**：在 `[lo, hi)` 内定位后调用 `umm.erase(it)`，或直接用 C++20 `std::erase_if`；
- **⚠️ 不要在 `unordered_multimap` 里把迭代器长期存作外部取消句柄**：与红黑树 [`std::multimap`](/blog/posts/cpp-stl-multimap-complete-guide/) 不同，**哈希表一旦 Rehash，所有旧迭代器都会失效**！需要长期取消句柄时，请存一个自增 `uint64_t id`（并在 `equal_range(topic)` 内按 `id` 定位删除）或使用 `std::multimap`。

### 2.2 工程选型对比

| 对比维度        | `std::unordered_multimap<K, V>`                  | `std::unordered_map<K, std::vector<V>>`        |
| :-------------- | :----------------------------------------------- | :--------------------------------------------- |
| 缓存局部性      | 每条记录独立节点，链表跳转较多                   | **同键下全部值连续存放，批量遍历极快**         |
| 单条增删 / 改键 | **单条删均摊 $O(1)$，支持 `extract` 零分配改键** | 删中间元素需搬移或 swap-pop；改键需跨 `vector` |
| 空键自动清理    | 删光某键的最后一条记录后键自然消失               | 需手动判断 `vec.empty()` 再删外层 `map` 键     |
| 典型场景        | 多值 HTTP Header、低频改键/删单条索引            | 图邻接表、分组聚合、高频整组遍历               |

---

## 三、高频实战：轻量级发布-订阅事件总线（EventBus）

利用 C++20 透明哈希支持用 `std::string_view` 零堆分配发布事件，并用自增 `SubId` 代替迭代器作退订凭证（彻底规避 Rehash 迭代器失效风险）：

```cpp title="基于 std::unordered_multimap + C++20 透明哈希的事件总线"
#include <cstdint>
#include <functional>
#include <iostream>
#include <string>
#include <string_view>
#include <unordered_map>
#include <utility>

struct StringHash {
    using is_transparent = void;
    std::size_t operator()(std::string_view sv) const noexcept {
        return std::hash<std::string_view>{}(sv);
    }
};

class EventBus {
public:
    using Callback = std::function<void(std::string_view)>;

    std::uint64_t subscribe(std::string topic, Callback cb) {
        std::uint64_t id = ++next_id_;
        subs_.emplace(std::move(topic), Entry{id, std::move(cb)});
        return id;
    }

    bool unsubscribe(std::string_view topic, std::uint64_t id) {
        auto [lo, hi] = subs_.equal_range(topic);
        for (auto it = lo; it != hi; ++it) {
            if (it->second.id == id) {
                subs_.erase(it);  // 精准单删，绝不用 subs_.erase(topic)
                return true;
            }
        }
        return false;
    }

    void publish(std::string_view topic, std::string_view payload) const {
        auto [lo, hi] = subs_.equal_range(topic);  // C++20 透明查找，零堆分配
        for (auto it = lo; it != hi; ++it) {
            it->second.cb(payload);
        }
    }

private:
    struct Entry {
        std::uint64_t id;
        Callback cb;
    };
    std::uint64_t next_id_ = 0;
    std::unordered_multimap<std::string, Entry, StringHash, std::equal_to<>> subs_;
};

int main() {
    EventBus bus;
    auto id1 = bus.subscribe("order.created", [](std::string_view msg) {
        std::cout << "[Inventory] " << msg << '\n';
    });
    auto id2 = bus.subscribe("order.created", [](std::string_view msg) {
        std::cout << "[Email] " << msg << '\n';
    });

    bus.publish("order.created", "#1001");
    bus.unsubscribe("order.created", id2);
    (void)id1;
    bus.publish("order.created", "#1002");  // 仅触发 Inventory
    return 0;
}
```

---

## 四、STL 四大无序关联容器终极对照表

| 对比维度            | [`unordered_set`](/blog/posts/cpp-stl-unordered-set-complete-guide/) | [`unordered_multiset`](/blog/posts/cpp-stl-unordered-multiset-complete-guide/) | [`unordered_map`](/blog/posts/cpp-stl-unordered-map-complete-guide/) | **`unordered_multimap`** |
| :------------------ | :------------------------------------------------------------------- | :----------------------------------------------------------------------------- | :------------------------------------------------------------------- | :----------------------- |
| 头文件              | `<unordered_set>`                                                    | `<unordered_set>`                                                              | `<unordered_map>`                                                    | `<unordered_map>`        |
| 存储内容            | 仅键 `Key`                                                           | 仅键 `Key`                                                                     | `pair<const Key, T>`                                                 | `pair<const Key, T>`     |
| 允许重复键？        | ❌ 唯一                                                              | ✅ 允许（同键聚簇）                                                            | ❌ 唯一                                                              | ✅ 允许（同键聚簇）      |
| `operator[]` / `at` | ❌                                                                   | ❌                                                                             | ✅                                                                   | ❌                       |
| `insert` 单元素返回 | `pair<it, bool>`                                                     | **`iterator`**                                                                 | `pair<it, bool>`                                                     | **`iterator`**           |
| `try_emplace` 等    | ❌                                                                   | ❌                                                                             | ✅（C++17）                                                          | ❌                       |
| `erase(key)` 行为   | 最多删 1 个                                                          | **全删所有副本**                                                               | 最多删 1 个                                                          | **全删该键全部条目**     |
| `count(key)` 复杂度 | 均摊 $O(1)$                                                          | **均摊 $O(m)$**                                                                | 均摊 $O(1)$                                                          | **均摊 $O(m)$**          |
| `merge(src)` 行为   | 冲突留在 `src`                                                       | **全部吸干**                                                                   | 冲突留在 `src`                                                       | **全部吸干**             |
| 迭代器 / 关系运算   | 前向 / 仅 `==` `!=`                                                  | 前向 / 仅 `==` `!=`                                                            | 前向 / 仅 `==` `!=`                                                  | 前向 / 仅 `==` `!=`      |

---

## 参考资料

1. [cplusplus.com — `std::unordered_multimap` 官方参考文档](https://cplusplus.com/reference/unordered_map/unordered_multimap/)
2. [cplusplus.com — `std::unordered_multimap::equal_range` 参考](https://cplusplus.com/reference/unordered_map/unordered_multimap/equal_range/)
3. [cplusplus.com — `std::unordered_multimap::insert` 参考](https://cplusplus.com/reference/unordered_map/unordered_multimap/insert/)
4. 本专栏关联篇：[std::unordered_map 速查手册](/blog/posts/cpp-stl-unordered-map-complete-guide/)、[std::multimap 速查手册](/blog/posts/cpp-stl-multimap-complete-guide/)、[std::unordered_multiset 速查手册](/blog/posts/cpp-stl-unordered-multiset-complete-guide/)
