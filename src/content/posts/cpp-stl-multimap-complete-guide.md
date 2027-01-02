---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:05:30Z
title: "C++ STL std::multimap 完全教程：一对多红黑树映射、equal_range 检索、与 map<K, vector<V>> 权衡及可取消定时器实战"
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
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透有序一对多键值容器 std::multimap：系统梳理为何删去 operator[]/at()/try_emplace、insert 直接返 iterator、equal_range 遍历与精确单删技巧、与 std::map<K, std::vector<V>> 的工程选型权衡，并实战基于迭代器句柄与 C++17 extract 零分配改期的可取消定时器调度器，最后给出 STL 四大有序关联容器终极对照表。
---

在上一篇 [`std::map` 完全教程](/blog/posts/cpp-stl-map-complete-guide/) 中，每个键（`Key`）只能唯一对应一个值。可一旦业务需要 **「一个键按顺序映射多个值」**——例如同一时间戳触发多个定时回调、同一作者名下多本著作、同一分数段的多名候选人——同一头文件 `<map>` 里的 **`std::multimap`**（**有序多重映射**）就是专门为此而生的标准工具。

对照 [cplusplus.com 的 `std::multimap` 参考文档](https://cplusplus.com/reference/map/multimap/)，它同样以 **红黑树** 为底层，存储 `std::pair<const Key, T>`，按 `Key` 严格排序且支持 $O(\log n)$ 范围查询；唯一的变化是允许**多个等价键共存**。

但这个「允许键重复」让它的接口与 `std::map` 拉开了 **5 处不可忽视的区别**——在动手写代码前，先用一张表把 **`std::multimap<K, V>`**、[**`std::map<K, V>`**](/blog/posts/cpp-stl-map-complete-guide/) 与工程里常见的 **`std::map<K, std::vector<V>>`** 横向拆透：

| 对比维度                      | `std::map<K, V>`       | **`std::multimap<K, V>`**                    | `std::map<K, std::vector<V>>`            |
| :---------------------------- | :--------------------- | :------------------------------------------- | :--------------------------------------- |
| **一对多映射**                | ❌ 键必须唯一          | ✅ **原生支持同键多值（C++11 保序插入）**    | ✅ 用内层 `vector` 装多个值              |
| **`operator[]` / `at()`**     | ✅ 支持                | ❌ **刻意不提供**（单键对应多值有二义性）    | ✅ `m[k]` 直接拿到整个 `vector<V>&`      |
| **`insert` / `emplace` 返回** | `pair<iterator, bool>` | **直接返回 `iterator`**（插入永不失败）      | 视操作而定                               |
| **单条记录句柄稳定性**        | 极稳                   | **极稳（每个 `(k, v)` 有永不失效的迭代器）** | `vector` 扩容或删除会使内层指针/索引失效 |
| **删空最后一条值时**          | 直接删节点             | **自动清除该键，绝不残留空桶**               | 需手动判断 `vec.empty()` 再删外层键      |
| **同键海量值内存效率**        | —                      | 每条记录占 1 个红黑树节点（约 32B 额外头）   | **更省内存、缓存更连续**                 |

## Table of contents

---

## 一、类模板声明、底层特性与成员类型

### 1.1 类模板声明

包含头文件 `<map>` 即可使用：

```cpp
#include <functional>
#include <map>

template <
    class Key,                                            // multimap::key_type
    class T,                                              // multimap::mapped_type
    class Compare = std::less<Key>,                       // multimap::key_compare
    class Alloc = std::allocator<std::pair<const Key, T>> // multimap::allocator_type
>
class multimap;
```

- 节点类型依然是 **`std::pair<const Key, T>`**：`it->first` 为只读 `const Key`，`it->second` 可随时修改；
- **C++11 保序保证**：不带 hint 的 `insert` / `emplace` 永远把新元素插在所有等价键的**末尾（`upper_bound`）**，同键多条记录严格保留插入先后顺序；
- 成员类型与 `std::map` 完全一致（共 16 个传统类型别名 + C++17 `node_type`，包括 `mapped_type` 与仅比较 `.first` 的嵌套比较类 `value_compare`）。

### 1.2 为什么 `std::multimap` 砍掉了 4 个 `std::map` 常用接口？

初用 `std::multimap` 时最容易写错的编译报错，全都源于它刻意删去了以下 4 个只在「键唯一」下才有明确语义的接口：

1. ❌ **没有 `mm[k]`**（不知道该返回同键下的哪一个值）；
2. ❌ **没有 `mm.at(k)`**（同理）；
3. ❌ **没有 `try_emplace()`**（不存在“键冲突就不插”的场景）；
4. ❌ **没有 `insert_or_assign()`**（不存在“键存在就覆盖哪一条”的语义）。

---

## 二、全量 API 速查与核心操作实测

### 2.1 接口与复杂度速查表

| 分类   | 成员函数                                          | 时间复杂度                     | 关键说明                                                                    |
| :----- | :------------------------------------------------ | :----------------------------- | :-------------------------------------------------------------------------- |
| 构造   | `(constructor)` / `operator=`                     | $O(n \log n)$                  | 保留全部同键条目（支持初始化列表与 C++17 CTAD）                             |
| 迭代器 | `begin`/`end`、`rbegin`/`rend`、`c*`（8 个）      | $O(1)$                         | 双向迭代器，按 `Key` 升序遍历（同键按插入顺序）                             |
| 容量   | `empty()`、`size()`、`max_size()`                 | $O(1)$                         | `size()` 为所有 `(k, v)` 条目的总条数                                       |
| 修改   | `insert(...)` / `emplace(args...)`                | $O(\log n)$                    | **直接返回新节点 `iterator`**（非 `pair`）                                  |
| 修改   | `insert(hint, val)` / `emplace_hint(...)`         | 命中提示摊还 $O(1)$            | 精准紧贴 `hint` 前插入时摊还 $O(1)$                                         |
| 修改   | `erase(pos)` / `erase(first, last)`               | 摊还 $O(1)$ / $O(k + \log n)$  | **只删单条记录用 `erase(pos)`**，返回后继有效迭代器                         |
| 修改   | **`erase(key)`**                                  | **$O(\log n + m)$**            | **删光该键对应的全部 $m$ 条记录**，返回删除总数                             |
| 修改   | `extract(key / pos)` / `merge(other)`（C++17）    | $O(\log n)$ / $O(m \log(n+m))$ | **`extract` 只摘 1 条记录**（可零分配改 `nh.key()` 重插）；`merge` 全量迁移 |
| 查询   | **`equal_range(key)`**                            | **$O(\log n)$**                | **核心检索接口**：返回同键全部条目的 `[lo, hi)` 精确区间                    |
| 查询   | `find(key)` / `contains(key)`（C++20）            | $O(\log n)$                    | `find` 返回任意一条匹配记录；判存在首选 `contains`                          |
| 查询   | `count(key)`                                      | **$O(\log n + m)$**            | 返回该键对应的总条数（切忌拿 `count > 0` 判存在）                           |
| 查询   | `lower_bound(key)` / `upper_bound(key)`           | $O(\log n)$                    | 首个键 $\ge k$ 与首个键 $> k$ 的迭代器                                      |
| 观察器 | `key_comp()` / `value_comp()` / `get_allocator()` | $O(1)$                         | 与 `std::map` 一致                                                          |

### 2.2 实测代码：`emplace`、`equal_range` 检索、精确单删、C++17 `extract` 与透明比较器

```cpp title="std::multimap 全核心操作与 C++14/C++17 特性实测"
#include <iostream>
#include <map>
#include <string>
#include <string_view>

int main() {
    // 开启 C++14 透明比较器 std::less<>，支持 string_view / 字面量零分配查找
    std::multimap<std::string, std::string, std::less<>> authors;

    // 1. emplace 直接返回 iterator，同键按插入顺序排列
    authors.emplace("Scott Meyers", "Effective C++");
    authors.emplace("Scott Meyers", "Effective Modern C++");
    authors.emplace("Bjarne Stroustrup", "The C++ Programming Language");
    authors.emplace("Scott Meyers", "More Effective C++");

    // 2. equal_range：遍历同一键对应的全部值，并演示原地修改 mapped_type
    std::string_view target = "Scott Meyers";
    auto [lo, hi] = authors.equal_range(target); // 零临时 std::string 构造！
    std::cout << "Books by " << target << ":\n";
    for (auto it = lo; it != hi; ++it) {
        if (it->second == "Effective C++") {
            it->second += " (3rd Ed.)"; // ✅ value 可修改，key 只读
        }
        std::cout << "  - " << it->second << '\n';
    }

    // 3. 精确删除同键下的【某一条】特定记录（绝不要直接调 authors.erase("Scott Meyers")！）
    for (auto it = lo; it != hi; ) {
        if (it->second == "More Effective C++") {
            it = authors.erase(it); // 只删这一条！
        } else {
            ++it;
        }
    }

    // 4. C++17 extract：零堆分配修改某一条记录的键并插回
    if (auto it = authors.find(std::string_view("Bjarne Stroustrup")); it != authors.end()) {
        auto nh = authors.extract(it);
        nh.key() = "B. Stroustrup";
        authors.insert(std::move(nh));
    }

    std::cout << "Final catalog (" << authors.size() << " entries):\n";
    for (const auto& [author, book] : authors) {
        std::cout << "  [" << author << "] " << book << '\n';
    }
    return 0;
}
```

---

## 三、经典工程实战：可 $O(1)$ 取消、零分配改期的定时任务调度器

什么时候 **`std::multimap`** 比 `std::priority_queue` 和 `std::map<K, std::vector<V>>` 都更优雅？

答案就是系统编程里极为经典的 **定时任务调度器（Timer Scheduler）**：

- **同一时刻可能挂载多个任务** → 键（到期时间戳 `expire_ms`）必须允许重复，且同时间戳按注册顺序触发；
- **必须支持随时 $O(1)$ 取消任意未到期任务** → `std::multimap` 插入/删除其他节点时迭代器永不失效，因此直接把 `iterator` 包装为 `TimerHandle` 返回，取消时只需一行 `timers_.erase(handle)`；
- **必须支持零分配改期（Reschedule）** → 借助 C++17 **`extract(handle)`** 把节点摘下改掉 `nh.key()` 再插回，全程 **0 次堆分配、0 次任务对象拷贝**；
- **按时间顺序批量触发到期任务** → 只要 `timers_.begin()->first <= now_ms`，循环取出队头触发并弹出即可！

```cpp title="std::multimap 系统实战：支持 O(1) 取消与零分配改期的定时器调度器"
#include <cassert>
#include <cstdint>
#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <vector>

class TimerScheduler {
public:
    struct Task {
        std::string name;
        std::function<void()> callback;
    };

    using MapType = std::multimap<std::int64_t, Task>;
    using Handle = MapType::iterator;

    // 注册定时任务，返回稳定句柄（其他任务增删永不使之失效）
    Handle schedule(std::int64_t expire_ms, std::string name, std::function<void()> cb) {
        return timers_.emplace(expire_ms, Task{std::move(name), std::move(cb)});
    }

    // 摊还 O(1) 精确取消单个任务（哪怕同一时间戳还有其他任务也不受影响！）
    void cancel(Handle h) {
        timers_.erase(h);
    }

    // C++17 零堆分配改期：不拷贝 Task，不释放红黑树节点！
    Handle reschedule(Handle h, std::int64_t new_expire_ms) {
        auto nh = timers_.extract(h);
        nh.key() = new_expire_ms;
        return timers_.insert(std::move(nh));
    }

    // 触发所有到期时间 <= now_ms 的任务
    std::size_t poll(std::int64_t now_ms) {
        std::size_t fired = 0;
        while (!timers_.empty() && timers_.begin()->first <= now_ms) {
            auto node = timers_.extract(timers_.begin()); // 摘出后再执行，防止回调重入污染迭代
            node.mapped().callback();
            ++fired;
        }
        return fired;
    }

    std::size_t pending() const noexcept { return timers_.size(); }

private:
    MapType timers_;
};

int main() {
    TimerScheduler sched;
    std::vector<std::string> log;

    auto h1 = sched.schedule(100, "heartbeat", [&] { log.push_back("heartbeat@100"); });
    auto h2 = sched.schedule(100, "flush_log", [&] { log.push_back("flush_log@100"); });
    auto h3 = sched.schedule(200, "timeout",   [&] { log.push_back("timeout@200"); });

    // 取消同一毫秒（100ms）里的第 2 个任务；把 200ms 的任务改期提前到 50ms
    sched.cancel(h2);
    sched.reschedule(h3, 50);
    (void)h1;

    std::size_t count = sched.poll(120);
    assert(count == 2);
    assert(sched.pending() == 0);
    assert((log == std::vector<std::string>{"timeout@200", "heartbeat@100"}));

    std::cout << "TimerScheduler fired order: ";
    for (const auto& s : log) std::cout << s << " -> ";
    std::cout << "DONE\n";
    return 0;
}
```

> [!TIP]
> 注意 `poll()` 里用 `auto node = timers_.extract(timers_.begin());` 先将节点从红黑树里摘出再执行 `callback()`——这样即使回调函数内部反过来再次调用 `schedule()` 或 `cancel()`，也绝不会破坏正在遍历的树结构！

---

## 四、避坑清单、现代 C++ 演进与 STL 四大有序关联容器终极对照

### 4.1 使用 `std::multimap` 最容易踩的 4 个高频坑

1. **习惯性写 `mm[k]` / `mm.at(k)`**：直接编译报错；插入用 `emplace(k, v)`，读取用 `equal_range(k)` 或 `find(k)`。
2. **想删某一条记录却误调 `mm.erase(k)`**：`erase(key)` 会把该键关联的**全部记录**清光；删单条必须传入精准迭代器 `mm.erase(it)`。
3. **用 `mm.count(k) > 0` 判断键是否存在**：当该键有 $m$ 条记录时复杂度为 $O(\log n + m)$；判存在一律改用 **C++20 `mm.contains(k)`** 或 **`mm.find(k) != mm.end()`**（严格 $O(\log n)$）。
4. **同键挂成千上万条极小记录却不用 `std::map<K, std::vector<V>>`**：如果不需要单条迭代器稳定性、也不需要频繁随机删除中间条目，把同键的值打包进连续 `std::vector` 能大幅节省内存并提升 CPU 缓存命中率。

### 4.2 现代 C++（C++11 ~ C++23）演进速查

| 标准版本  | 新增特性                                               | 实用价值                                                    |
| :-------- | :----------------------------------------------------- | :---------------------------------------------------------- |
| **C++11** | 同键保序插入、`emplace`/`emplace_hint`、`erase` 返后继 | 等价键严格按插入顺序排列，循环删除更安全                    |
| **C++14** | 透明比较器 `std::less<>` 异构查找                      | `equal_range(sv)` / `find("key")` 零临时 `std::string` 分配 |
| **C++17** | CTAD、结构化绑定、`extract()`、`merge()`               | 零堆分配修改单条记录的键（如定时器改期），零拷贝跨树合并    |
| **C++20** | `contains()`、`std::erase_if()`、`<=>`                 | $O(\log n)$ 判存在与一行按谓词安全删除                      |
| **C++23** | `insert_range(rg)`、`std::from_range` 构造             | 直接从任意 Ranges 键值对视图批量构建或追加                  |

### 4.3 收官总表：STL 四大红黑树有序关联容器一图定乾坤

至此，基于红黑树的 STL 四大有序关联容器全部收官！对比选型只需记住两个维度（**是否带 Mapped Value** × **是否允许重复键**）：

| 容器                                                                   | 键唯一性 | 是否带值（`mapped_type`） | `operator[]` / `at()` | `insert` 返回值        | `erase(key)` 影响 | 典型主场                                 |
| :--------------------------------------------------------------------- | :------- | :------------------------ | :-------------------- | :--------------------- | :---------------- | :--------------------------------------- |
| [**`std::set<K>`**](/blog/posts/cpp-stl-set-complete-guide/)           | ✅ 唯一  | ❌ 仅键                   | ❌                    | `pair<iterator, bool>` | 最多 1 个         | 有序去重、区间日程冲突检测、前驱后继查询 |
| [**`std::multiset<K>`**](/blog/posts/cpp-stl-multiset-complete-guide/) | 允许重复 | ❌ 仅键                   | ❌                    | `iterator`             | **全部等价元素**  | 滑动窗口中位数、带重复值的可删除优先队列 |
| [**`std::map<K, V>`**](/blog/posts/cpp-stl-map-complete-guide/)        | ✅ 唯一  | ✅ 键值对                 | ✅ 支持               | `pair<iterator, bool>` | 最多 1 条         | 有序字典、MVCC 时间版本快照、词频统计    |
| **`std::multimap<K, V>`**（本文）                                      | 允许重复 | ✅ 键值对                 | ❌                    | `iterator`             | **全部等价条目**  | 可取消/零分配改期定时器、有序一对多索引  |

---

### 参考资料

- [cplusplus.com — `std::multimap` Class Template Reference](https://cplusplus.com/reference/map/multimap/)
- [cplusplus.com — `std::multimap::insert` Reference](https://cplusplus.com/reference/map/multimap/insert/)
- [cplusplus.com — `std::multimap::erase` Reference](https://cplusplus.com/reference/map/multimap/erase/)
- [cplusplus.com — `std::multimap::equal_range` Reference](https://cplusplus.com/reference/map/multimap/equal_range/)
