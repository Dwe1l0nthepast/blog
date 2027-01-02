---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:07:00Z
title: "C++ STL std::unordered_multimap 完全教程：哈希一对多映射、equal_range 检索、事件总线实战与 STL 无序容器全景收官"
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
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透哈希一对多关联容器 std::unordered_multimap：梳理同键聚簇哈希桶架构、与 unordered_map/multimap/unordered_map<K, vector<V>> 的工程权衡、equal_range 与 C++20 透明哈希零分配检索，并实战轻量级发布-订阅事件总线（EventBus），最后奉上 STL 四大无序关联容器终极对照表。
---

今天我们迎来 C++ STL 无序关联容器四件套的收官之作——定义在头文件 `<unordered_map>` 中的 **`std::unordered_multimap`**（**无序多重映射**）。至此，标准库 16 款核心经典容器（5 大序列容器 + 3 大容器适配器 + 4 大有序红黑树容器 + 4 大无序哈希容器）即将全部拼图合拢！

对照 [cplusplus.com 的 `std::unordered_multimap` 参考文档](https://cplusplus.com/reference/unordered_map/unordered_multimap/)，它是拉链哈希表与「一对多键值映射」的结合体：

- **关联式 + 无序哈希**：平均 $O(1)$ 按 `Key` 定位所在桶，元素不排序；
- **键值映射（Map）**：节点为 **`std::pair<const Key, T>`**（键只读，值可随时原地修改）；
- **允许重复键（Multiple equivalent keys）**：同键条目在同一个桶内**聚簇相邻存放**，支持 `equal_range(k)` 一次性遍历该键全部值。

动手写代码前，先用一张对比表把 **`std::unordered_multimap<K, V>`** 与最常拿来和它作比较的三个方案摆在一起：

| 对比维度                  | **`std::unordered_multimap<K, V>`** | [`std::unordered_map<K, V>`](/blog/posts/cpp-stl-unordered-map-complete-guide/) | [`std::multimap<K, V>`](/blog/posts/cpp-stl-multimap-complete-guide/) | `std::unordered_map<K, std::vector<V>>` |
| :------------------------ | :---------------------------------- | :------------------------------------------------------------------------------ | :-------------------------------------------------------------------- | :-------------------------------------- |
| **底层结构**              | **拉链法哈希表（同键聚簇）**        | 拉链法哈希表                                                                    | 红黑树                                                                | 哈希表 + 内层连续数组                   |
| **平均查找复杂度**        | **$O(1)$ 定位桶，$O(m)$ 遍历同键**  | $O(1)$                                                                          | $O(\log n)$（有序支持范围查）                                         | $O(1)$ 拿整组 `vector<V>&`              |
| **`operator[]` / `at()`** | ❌ **不提供**                       | ✅ 支持                                                                         | ❌ 不提供                                                             | ✅ `m[k]` 直接访问整组                  |
| **`insert` / `emplace`**  | **直接返回 `iterator`**             | `pair<iterator, bool>`                                                          | 直接返回 `iterator`                                                   | 视操作而定                              |
| **同键插入顺序保证**      | ❌ rehash 后**不保证**保持插入先后  | —                                                                               | ✅ C++11 起严格保序                                                   | ✅ 内层 `vector` 严格保序               |
| **单条值引用稳定性**      | **rehash 不使元素指针与引用失效！** | 同样稳定                                                                        | 极稳（迭代器也永不失效）                                              | 内层 `vector` 扩容会使元素引用失效      |
| **删空最后一条值时**      | **自动清除该键，绝不留空容器**      | 直接删节点                                                                      | 自动清除该键                                                          | 需手动判断 `vec.empty()` 再删外层键     |

## Table of contents

---

## 一、类模板声明、同键聚簇特性与删去的 4 个接口

### 1.1 类模板声明

与 `std::unordered_map` 共享 `<unordered_map>` 头文件（没有单独的 `<unordered_multimap>`）：

```cpp
#include <functional>
#include <unordered_map>

template <
    class Key,                                            // key_type
    class T,                                              // mapped_type
    class Hash = std::hash<Key>,                          // hasher
    class Pred = std::equal_to<Key>,                      // key_equal
    class Alloc = std::allocator<std::pair<const Key, T>> // allocator_type
>
class unordered_multimap;
```

- 具备与 `std::unordered_map` 完全一致的 16 个标准成员类型（含 `mapped_type`、`value_type = std::pair<const Key, T>`、`hasher`、`key_equal`、`local_iterator` 及 C++17 `node_type`）；
- 所有迭代器均为前向迭代器（只支持 `++`，`iterator` 可改 `it->second`，不可改 `it->first`）。

### 1.2 与 `std::unordered_map` 相比刻意删去的 4 个接口

由于单键对应多值，以下 4 个只在键唯一时才有明确语义的接口被刻意移除：

- ❌ 无 `operator[]`
- ❌ 无 `at()`
- ❌ 无 `try_emplace()`
- ❌ 无 `insert_or_assign()`

同时提醒一条与红黑树版 `std::multimap` 的细微差别：**`std::unordered_multimap` 仅保证同键元素聚簇在一起（可被 `equal_range` 连续扫完），但在发生 `rehash` 后并不保证它们维持最初的插入先后顺序**。

---

## 二、全量 API 速查与核心操作实测

| 分类     | 成员函数                                                                                                         | 平均复杂度      | 说明                                                           |
| :------- | :--------------------------------------------------------------------------------------------------------------- | :-------------- | :------------------------------------------------------------- |
| 构造     | `(constructor)` / `operator=`                                                                                    | $O(n)$          | 保留全部同键条目（支持初始化列表与 C++17 CTAD）                |
| 容量     | `empty()`、`size()`、`max_size()`                                                                                | $O(1)$          | `size()` 为全部 `(k, v)` 条目总数                              |
| 迭代器   | `begin()`/`end()`、`cbegin()`/`cend()`（含单桶 `begin(i)`）                                                      | $O(1)$          | 前向迭代器；`it->second` 可修改                                |
| 查找     | **`equal_range(k)`**                                                                                             | **$O(1)$ 定位** | **主力查询接口**：返回 `[lo, hi)` 框出同键全部条目             |
| 查找     | `find(k)` / C++20 **`contains(k)`** / `count(k)`                                                                 | $O(1)$ / $O(m)$ | 判存在用 `contains(k)` 或 `find(k) != end()`，勿用 `count > 0` |
| 修改     | `insert(...)` / `emplace(args...)` / `emplace_hint`                                                              | **$O(1)$**      | **直接返回新元素 `iterator`**（非 `pair`）                     |
| 修改     | `erase(pos)` / **`erase(key)`** / `erase(first, last)`                                                           | $O(1)$ / $O(m)$ | 删单条用 `erase(pos)`；按 `key` 删会**清光该键全部条目**       |
| 修改     | `clear()`、`swap()`、C++17 `extract()` / `merge()`、C++20 `std::erase_if`                                        | $O(1)$ / $O(n)$ | `extract` 仅摘单条可零分配改键；`merge` 全量迁移               |
| 桶与策略 | `bucket_count()`、`bucket_size(i)`、`bucket(k)`、`load_factor()`、`max_load_factor()`、`rehash(n)`、`reserve(n)` | $O(1)$ / $O(n)$ | 已知条数提前调 **`reserve(N)`**                                |
| 观察器   | `hash_function()`、`key_eq()`、`get_allocator()`                                                                 | $O(1)$          | 获取哈希器、相等谓词与配置器                                   |

```cpp title="std::unordered_multimap 全量核心操作：equal_range、透明哈希、精确单删与 C++17 extract"
#include <functional>
#include <iostream>
#include <string>
#include <string_view>
#include <unordered_map>

struct TransparentStringHash {
    using is_transparent = void;
    std::size_t operator()(std::string_view sv) const noexcept {
        return std::hash<std::string_view>{}(sv);
    }
};

int main() {
    std::unordered_multimap<std::string, std::string, TransparentStringHash, std::equal_to<>> headers;
    headers.reserve(8);

    // 1. HTTP 响应头天然允许同名多值（如多个 Set-Cookie）
    headers.emplace("Content-Type", "application/json");
    headers.emplace("Set-Cookie", "sid=abc123; HttpOnly");
    headers.emplace("Set-Cookie", "theme=dark; Path=/");
    headers.emplace("Set-Cookie", "lang=zh-CN; Path=/");

    // 2. C++20 透明哈希 + equal_range：用 string_view 零堆分配检索全部同名头！
    std::string_view cookie_key = "Set-Cookie";
    auto [lo, hi] = headers.equal_range(cookie_key);
    std::cout << "Set-Cookie headers (" << headers.count(cookie_key) << "):\n";
    for (auto it = lo; it != hi; ++it) {
        std::cout << "  " << it->second << '\n';
    }

    // 3. 精确删除其中【一条】特定 Cookie（绝不要调 headers.erase("Set-Cookie") 全清！）
    for (auto it = lo; it != hi; ) {
        if (it->second.starts_with("theme=")) {
            it = headers.erase(it);
        } else {
            ++it;
        }
    }

    // 4. C++17 extract：零堆分配修改某一条记录的键名
    if (auto it = headers.find(std::string_view("Content-Type")); it != headers.end()) {
        auto nh = headers.extract(it);
        nh.key() = "X-Content-Type";
        headers.insert(std::move(nh));
    }

    std::cout << "remaining total = " << headers.size()
              << ", contains X-Content-Type? " << std::boolalpha
              << headers.contains(std::string_view("X-Content-Type")) << '\n';
    return 0;
}
```

---

## 三、经典工程实战：零分配派发的轻量级事件总线（Event Bus）

在 GUI 框架、游戏引擎或微服务模块解耦中，进程内 **发布-订阅事件总线（Event Bus）** 需要把一个事件主题（`topic`）映射到多个监听回调（`Listener`）：

- 高频 `publish(topic, payload)` 路径只需平均 **$O(1)$ 哈希定位 + `equal_range(topic)`** 触发该主题下的全部订阅者（结合 C++20 透明哈希，派发过程 **0 次临时 `std::string` 堆分配**！）；
- `unsubscribe(topic, id)` 按订阅 ID 精准删除单条监听，并在最后一条订阅移除时**自动清理空主题**，无需手动维护空 `vector`！

```cpp title="std::unordered_multimap 工程实战：轻量级发布-订阅事件总线"
#include <cassert>
#include <cstdint>
#include <functional>
#include <iostream>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

class EventBus {
public:
    using Callback = std::function<void(std::string_view)>;

    struct Subscription {
        std::uint64_t id;
        Callback cb;
    };

    std::uint64_t subscribe(std::string topic, Callback cb) {
        std::uint64_t id = ++next_id_;
        subs_.emplace(std::move(topic), Subscription{id, std::move(cb)});
        return id;
    }

    bool unsubscribe(std::string_view topic, std::uint64_t id) {
        auto [lo, hi] = subs_.equal_range(topic);
        for (auto it = lo; it != hi; ++it) {
            if (it->second.id == id) {
                subs_.erase(it); // 精准移除这一条订阅，无空桶残留
                return true;
            }
        }
        return false;
    }

    // 热路径：透明哈希 string_view 零堆分配查表并广播
    void publish(std::string_view topic, std::string_view payload) const {
        auto [lo, hi] = subs_.equal_range(topic);
        for (auto it = lo; it != hi; ++it) {
            it->second.cb(payload);
        }
    }

private:
    struct StringHash {
        using is_transparent = void;
        std::size_t operator()(std::string_view sv) const noexcept {
            return std::hash<std::string_view>{}(sv);
        }
    };

    std::uint64_t next_id_ = 0;
    std::unordered_multimap<std::string, Subscription, StringHash, std::equal_to<>> subs_;
};

int main() {
    EventBus bus;
    std::vector<std::string> received;

    auto id1 = bus.subscribe("order.created", [&](std::string_view msg) {
        received.push_back("email:" + std::string(msg));
    });
    auto id2 = bus.subscribe("order.created", [&](std::string_view msg) {
        received.push_back("audit:" + std::string(msg));
    });

    bus.publish("order.created", "#1001");
    assert(received.size() == 2);

    // 取消其中一个监听器后再次广播
    assert(bus.unsubscribe("order.created", id1));
    (void)id2;
    received.clear();

    bus.publish("order.created", "#1002");
    assert((received == std::vector<std::string>{"audit:#1002"}));

    std::cout << "EventBus pub/sub checks passed!\n";
    return 0;
}
```

---

## 四、避坑清单、现代 C++ 演进与 STL 四大无序关联容器收官表

### 4.1 使用 `std::unordered_multimap` 最容易踩的 4 个高频坑

1. **习惯性写 `umm[k]` / `umm.at(k)`**：编译报错！写入用 `emplace(k, v)`，查询用 `equal_range(k)` / `find(k)`。
2. **删单条却误调 `umm.erase(k)`**：会清光该键对应的**全部条目**；删单条必须在 `equal_range(k)` 中匹配后传入迭代器 `umm.erase(it)`。
3. **拿 `umm.count(k) > 0` 判存在**：复杂度 $O(m)$；判存在一律用 **C++20 `umm.contains(k)`** 或 **`umm.find(k) != umm.end()`**（平均 $O(1)$）。
4. **单键挂成千上万条值却盲用 `std::unordered_multimap`**：
   同一键的所有条目全挤在同一条桶链里，且每条记录都有额外节点内存开销；当每键对应大量值且不依赖单条独立句柄稳定性时，**`std::unordered_map<K, std::vector<V>>`** 内存更紧凑、遍历更快，还天然保序！

### 4.2 现代 C++（C++11 ~ C++23）演进速查

| 标准版本  | 新增特性                                                  | 实用价值                                                     |
| :-------- | :-------------------------------------------------------- | :----------------------------------------------------------- |
| **C++11** | 引入 `<unordered_map>` 中的 `std::unordered_multimap`     | 补齐平均 $O(1)$ 哈希一对多映射                               |
| **C++17** | CTAD、结构化绑定、`extract()`（单条抽离）、`merge()`      | 零堆分配修改单条记录的键，零拷贝跨哈希表合并                 |
| **C++20** | **`contains()`**、**透明哈希异构查找**、`std::erase_if()` | 告别 `count > 0`；热路径 `equal_range(string_view)` 零堆分配 |
| **C++23** | `insert_range(rg)`、`std::from_range` 构造                | 直接从 Ranges 键值对视图批量建表或追加                       |

### 4.3 收官总表：STL 四大无序哈希容器一图速查

至此，STL 四大无序哈希关联容器（以及整个 C++ STL 16 大基础容器系列）全部收官！对比选型同样只需看清两个维度（**是否带值** × **是否允许重复键**）：

| 容器                                                                                       | 键唯一性 | 是否带值  | `operator[]` / `at()` | `insert` 返回值        | `erase(key)` 影响 | 典型主场                               |
| :----------------------------------------------------------------------------------------- | :------- | :-------- | :-------------------- | :--------------------- | :---------------- | :------------------------------------- |
| [**`std::unordered_set<K>`**](/blog/posts/cpp-stl-unordered-set-complete-guide/)           | ✅ 唯一  | ❌ 仅键   | ❌                    | `pair<iterator, bool>` | 最多 1 个         | 极速 $O(1)$ 去重、判存在、最长连续序列 |
| [**`std::unordered_multiset<K>`**](/blog/posts/cpp-stl-unordered-multiset-complete-guide/) | 允许重复 | ❌ 仅键   | ❌                    | `iterator`             | **全部等价副本**  | 带重复交集、同主键带独立载荷对象分组   |
| [**`std::unordered_map<K, V>`**](/blog/posts/cpp-stl-unordered-map-complete-guide/)        | ✅ 唯一  | ✅ 键值对 | ✅ 支持               | `pair<iterator, bool>` | 最多 1 条         | 默认哈希字典、频率统计、前缀和哈希降维 |
| **`std::unordered_multimap<K, V>`**（本文）                                                | 允许重复 | ✅ 键值对 | ❌                    | `iterator`             | **全部等价条目**  | HTTP 同名多头、轻量级 Pub/Sub 事件总线 |

---

### 参考资料

- [cplusplus.com — `std::unordered_multimap` Class Template Reference](https://cplusplus.com/reference/unordered_map/unordered_multimap/)
- [cplusplus.com — `std::unordered_multimap::insert` Reference](https://cplusplus.com/reference/unordered_map/unordered_multimap/insert/)
- [cplusplus.com — `std::unordered_multimap::erase` Reference](https://cplusplus.com/reference/unordered_map/unordered_multimap/erase/)
- [cplusplus.com — `std::unordered_multimap::equal_range` Reference](https://cplusplus.com/reference/unordered_map/unordered_multimap/equal_range/)
