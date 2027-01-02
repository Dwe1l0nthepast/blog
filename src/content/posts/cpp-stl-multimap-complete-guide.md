---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:05:30Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::multimap 速查与实战手册：全量成员函数、equal_range 检索、定时调度与有序容器总览"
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
  order: 4
description: 面向日常查阅与实战的 std::multimap 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，重点梳理为何无 operator[]/at()/try_emplace、insert 返回 iterator、equal_range 检索与精准单删、与 map<K, vector<V>> 选型权衡，并附基于迭代器句柄与 extract 改期的可取消定时器实战及 STL 四大有序关联容器终极对照表。
---

```cpp
#include <map>

template <
    class Key,
    class T,
    class Compare = std::less<Key>,
    class Alloc   = std::allocator<std::pair<const Key, T>>
>
class multimap;
```

- **底层结构**：与 [`std::map`](/blog/posts/cpp-stl-map-complete-guide/) 共用头文件 `<map>` 的**红黑树**，存储 `std::pair<const Key, T>`，**允许多个等价键映射到不同值**。
- **核心复杂度**：插入 / 迭代器单删 / `find` / `lower_bound` / `upper_bound` / `equal_range` 均为 **$O(\log n)$** · `count(k)` / `erase(k)` 为 **$O(\log n + m)$**。
- **迭代器类别**：双向迭代器；同一 `Key` 的所有条目按插入顺序（C++11 起）在树中相邻排列；**删除其他节点绝不令已有迭代器失效**（极适合当任务句柄）。
- **一句话选型**：需要**按键有序 + 一对多映射 + 高频单条按迭代器取消/改期**（如定时器调度器、事件时间线、索引倒排）时使用；若同键下条目成批整体读写，用 `std::map<Key, std::vector<T>>` 缓存更友好。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::multimap`](https://cplusplus.com/reference/map/multimap/)，标粗处为与 `std::map` 的关键接口差异。

| 分类         | 函数 / 语法                                       | 返回值                             | 复杂度                        | 一句话说明                                                              |
| :----------- | :------------------------------------------------ | :--------------------------------- | :---------------------------- | :---------------------------------------------------------------------- |
| **构造赋值** | `multimap(...)` / `operator=`                     | — / `multimap&`                    | $O(1)$ / $O(n \log n)$        | 保留所有重复键值对，按 `Key` 排序                                       |
| **元素访问** | **`operator[]` / `at()`**                         | **❌ 刻意不提供**                  | —                             | 一键对应多值，单值下标访问存在语义歧义                                  |
| **迭代器**   | `begin`/`end`/`cbegin`/`cend`/`rbegin`/`rend`     | 双向迭代器（`pair<const Key, T>`） | $O(1)$                        | 按键有序遍历；`it->first` 只读，`it->second` 可改                       |
| **容量查询** | `empty()` / `size()` / `max_size()`               | `bool` / `size_type`               | $O(1)$                        | `size()` 为全部键值对总数（含同键多条记录）                             |
| **修改器**   | **`insert({k, v})`** / **`emplace(k, v)`**        | **`iterator`**（非 `pair`！）      | $O(\log n)$                   | **永远成功**，直接返回新元素迭代器；无 `try_emplace`/`insert_or_assign` |
|              | `insert(hint, kv)` / `emplace_hint(h, ...)`       | `iterator`                         | 提示准确时摊还 $O(1)$         | 带提示插入                                                              |
|              | `insert(first, last)` / `insert(ilist)`           | `void`                             | $O(k \log(n+k))$              | 批量插入全部条目                                                        |
|              | **`erase(key)`**                                  | **`size_type`**（删掉的条数）      | **$O(\log n + m)$**           | **⚠️ 删除该键下的全部条目！**                                           |
|              | **`erase(pos)`** / `erase(f, l)`                  | `iterator`（被删后继）             | 摊还 $O(1)$ / $O(k)$          | **按迭代器只删 1 条**（单删必用此重载）                                 |
|              | `clear()` / `swap(other)`                         | `void`                             | $O(n)$ / $O(1)$               | 清空 / $O(1)$ 交换                                                      |
|              | **`extract(key)`** / `extract(pos)`               | `node_type`                        | $O(\log n)$ / 摊还 $O(1)$     | **C++17** 按键仅摘 1 条；按句柄摘下后可零分配改 `nh.key()` 再插回       |
|              | **`merge(source)`**                               | `void`                             | $O(m \log(n+m))$              | **C++17** 零分配**全部吸干** `source`（可来自 `map` 或 `multimap`）     |
| **有序查询** | `find(k)`                                         | `iterator` / `const_iterator`      | $O(\log n)$                   | 返回匹配 `k` 的任意一条（未找到返 `end()`）                             |
|              | `count(k)` / **`contains(k)`**                    | `size_type` / `bool`（C++20）      | $O(\log n + m)$ / $O(\log n)$ | 统计条数 / **判存在必用 `contains(k)` 或 `find != end`**                |
|              | `lower_bound(k)` / `upper_bound(k)`               | `iterator`                         | $O(\log n)$                   | 定位该键全部条目的起点 / 尾后哨兵                                       |
|              | **`equal_range(k)`**                              | `pair<iterator, iterator>`         | $O(\log n)$                   | **检索某键全部值的主力接口**，返回精确区间 `[lo, hi)`                   |
| **观察器**   | `key_comp()` / `value_comp()` / `get_allocator()` | 比较器 / 配置器                    | $O(1)$                        | 观察器与配置器                                                          |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=` / `std::swap`         | `bool` / `void`                    | $O(n)$ / $O(1)$               | 逐键值对字典序比较 / 交换                                               |
|              | `std::erase_if(mm, pred)`                         | `size_type`                        | $O(n)$                        | **C++20** 一行按条件（键或值）批量删除                                  |

---

## 二、核心接口用法：`emplace`、`equal_range` 与精确单删

- **插入**：由于无 `operator[]`，插入统一用 `mm.emplace(k, v)` 或 `mm.insert({k, v})`，返回值是**单个 `iterator`**（可用作后续 $O(1)$ 取消句柄）；
- **查询某键下的全部值**：一律使用 **`auto [lo, hi] = mm.equal_range(k);`**；
- **只删除某键下的某一条特定 `(k, target_val)`**：在 `equal_range(k)` 区间内遍历定位后再调用 `mm.erase(it)`，或直接用 C++20 `std::erase_if`；
- **清空某键下的全部条目**：直接 `mm.erase(k)`。

```cpp title="std::multimap 插入、equal_range 检索与按值精准单删"
#include <iostream>
#include <map>
#include <string>

int main() {
    std::multimap<std::string, std::string, std::less<>> books;
    books.emplace("Knuth", "TAOCP Vol.1");
    books.emplace("Knuth", "TAOCP Vol.2");
    books.emplace("Knuth", "Concrete Mathematics");
    books.emplace("Sutter", "Exceptional C++");

    // 1. equal_range 遍历某作者全部著作
    auto [lo, hi] = books.equal_range("Knuth");
    std::cout << "Knuth's books:\n";
    for (auto it = lo; it != hi; ++it) {
        std::cout << "  - " << it->second << '\n';
    }

    // 2. 只删 Knuth 名下的 "TAOCP Vol.2"（不动另外两本）
    for (auto it = lo; it != hi; ++it) {
        if (it->second == "TAOCP Vol.2") {
            books.erase(it);  // 只删单条！
            break;
        }
    }

    // 3. C++20 std::erase_if 按条件删
    std::erase_if(books, [](const auto& kv) { return kv.first == "Sutter"; });

    std::cout << "remaining count: " << books.size() << '\n';  // 2
    return 0;
}
```

---

## 三、工程选型：`std::multimap<K, V>` vs `std::map<K, std::vector<V>>`

| 对比维度           | `std::multimap<K, V>`                       | `std::map<K, std::vector<V>>`                 |
| :----------------- | :------------------------------------------ | :-------------------------------------------- |
| **缓存局部性**     | 每条记录独立树节点，内存偏碎                | **同键下的值连续存放，遍历极快且省节点内存**  |
| **按句柄单条删除** | **✅ 摊还 $O(1)$**（红黑树迭代器永不失效）  | ❌ `vector` 扩容令指针/下标失效，删中间需搬移 |
| **零分配改键**     | **✅ C++17 `extract()` 改 `nh.key()` 插回** | ❌ 需从旧 `vector` 移出再插入新键的 `vector`  |
| **整体读写同键组** | 需 `equal_range` 逐节点跳指针               | **✅ `m[k]` 一步拿到整组 `vector`**           |
| **适用结论**       | 定时器/调度器、高频单条取消或动态改键       | 分组聚合（Group By）、图邻接表、批量读写      |

---

## 四、高频实战：可取消、可零分配改期的定时器调度器

`std::multimap<Timestamp, Callback>` 天然具备三大优势：最早到期任务永远在 `begin()`（$O(1)$ 窥视）；同毫秒允许挂载多个任务；利用 `emplace` 返回的**迭代器做句柄**，既可摊还 **$O(1)$ 取消**，又可用 C++17 **`extract(handle)` 零堆分配改期**：

```cpp title="基于 std::multimap 句柄与 C++17 extract 改期的定时器调度器"
#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <utility>

class TimerScheduler {
public:
    using Map    = std::multimap<int, std::string>;  // {到期时间 ms, 任务名}
    using Handle = Map::iterator;

    Handle schedule(int at_ms, std::string task) {
        return tasks_.emplace(at_ms, std::move(task));
    }

    void cancel(Handle h) { tasks_.erase(h); }  // 摊还 O(1) 精准取消

    Handle reschedule(Handle h, int new_ms) {
        auto nh = tasks_.extract(h);  // C++17 零堆分配摘下节点
        nh.key() = new_ms;            // 原地改到期时间
        return tasks_.insert(std::move(nh));
    }

    void tick(int now_ms) {
        while (!tasks_.empty() && tasks_.begin()->first <= now_ms) {
            auto it = tasks_.begin();
            std::cout << "[t=" << it->first << "] run: " << it->second << '\n';
            tasks_.erase(it);
        }
    }

private:
    Map tasks_;
};

int main() {
    TimerScheduler sched;
    auto h1 = sched.schedule(100, "heartbeat");
    auto h2 = sched.schedule(100, "sync_metrics");  // 同一时间点允许多个任务
    auto h3 = sched.schedule(200, "cleanup");

    sched.cancel(h2);                   // 取消 sync_metrics
    h3 = sched.reschedule(h3, 50);      // 把 cleanup 提前到 t=50（零内存分配）
    (void)h1;

    sched.tick(150);  // 按序触发 t=50 cleanup, t=100 heartbeat
    return 0;
}
```

---

## 五、STL 四大有序关联容器终极对照表

| 对比维度            | [`std::set`](/blog/posts/cpp-stl-set-complete-guide/) | [`std::multiset`](/blog/posts/cpp-stl-multiset-complete-guide/) | [`std::map`](/blog/posts/cpp-stl-map-complete-guide/) | **`std::multimap`**  |
| :------------------ | :---------------------------------------------------- | :-------------------------------------------------------------- | :---------------------------------------------------- | :------------------- |
| 头文件              | `<set>`                                               | `<set>`                                                         | `<map>`                                               | `<map>`              |
| 存储内容            | 仅键 `Key`                                            | 仅键 `Key`                                                      | `pair<const Key, T>`                                  | `pair<const Key, T>` |
| 允许重复键？        | ❌ 唯一                                               | ✅ 允许                                                         | ❌ 唯一                                               | ✅ 允许              |
| `operator[]` / `at` | ❌                                                    | ❌                                                              | ✅                                                    | ❌                   |
| `insert` 单元素返回 | `pair<it, bool>`                                      | **`iterator`**                                                  | `pair<it, bool>`                                      | **`iterator`**       |
| `try_emplace` 等    | ❌                                                    | ❌                                                              | ✅（C++17）                                           | ❌                   |
| `erase(key)` 行为   | 最多删 1 个                                           | **全删所有等价键**                                              | 最多删 1 个                                           | **全删该键全部条目** |
| `count(key)` 复杂度 | $O(\log n)$                                           | **$O(\log n + m)$**                                             | $O(\log n)$                                           | **$O(\log n + m)$**  |
| `merge(src)` 行为   | 冲突节点留在 `src`                                    | **全部吸干**                                                    | 冲突节点留在 `src`                                    | **全部吸干**         |

---

## 参考资料

1. [cplusplus.com — `std::multimap` 官方参考文档](https://cplusplus.com/reference/map/multimap/)
2. [cplusplus.com — `std::multimap::equal_range` 参考](https://cplusplus.com/reference/map/multimap/equal_range/)
3. [cplusplus.com — `std::multimap::insert` 参考](https://cplusplus.com/reference/map/multimap/insert/)
4. 本专栏关联篇：[std::map 速查手册](/blog/posts/cpp-stl-map-complete-guide/)、[std::unordered_multimap 速查手册](/blog/posts/cpp-stl-unordered-multimap-complete-guide/)、[std::multiset 速查手册](/blog/posts/cpp-stl-multiset-complete-guide/)
