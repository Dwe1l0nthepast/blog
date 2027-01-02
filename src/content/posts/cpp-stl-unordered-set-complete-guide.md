---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:06:00Z
title: "C++ STL std::unordered_set 完全教程：拉链哈希桶、rehash 与 reserve、自定义哈希、C++20 异构查找与 O(n) 最长连续序列实战"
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
  order: 1
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透哈希无序唯一集合 std::unordered_set：从拉链哈希桶架构、负载因子与 rehash 时“迭代器失效但引用指针不失效”的标准机制切入，彻底分清 reserve 与 rehash、演示自定义结构体哈希组合（避开 h1 ^ h2 碰撞坑）与 C++20 透明哈希零分配查找，并实战 O(n) 最长连续序列与 Hash DoS 防护要点。
---

前面四篇我们完整通关了基于红黑树的有序关联容器（`set` / `multiset` / `map` / `multimap`）。今天正式进入 C++11 引入的 **无序关联容器（Unordered Associative Containers，底层为哈希表）** 篇章，第一站是日常去重与极速判重的主力——**`std::unordered_set`**。

对照 [cplusplus.com 的 `std::unordered_set` 参考文档](https://cplusplus.com/reference/unordered_set/unordered_set/)，它用「放弃元素排序」为代价，换来了**平均 $O(1)$ 的插入、删除与点查速度**：

- **关联式（Associative）**：按键（Key）定位元素；
- **无序哈希（Unordered）**：元素按哈希值散列进不同的桶（Bucket），遍历顺序与插入顺序无关、且 rehash 后会彻底打乱；
- **键即值（Set）**：元素值本身就是键，**存入后为 `const` 只读不可原地修改**；
- **唯一键（Unique keys）**：不允许存在两个满足 `KeyEqual`（默认 `==`）的重复元素（允许重复请用同一头文件 `<unordered_set>` 中的 `std::unordered_multiset`）；
- **配置器感知（Allocator-aware）**：由 `Allocator` 管理节点与桶数组内存。

先用一张核心对比表，明确 **`std::unordered_set`** 与红黑树版 [`std::set`](/blog/posts/cpp-stl-set-complete-guide/) 的分工边界：

| 对比维度              | **`std::unordered_set<T>`**                   | [`std::set<T>`](/blog/posts/cpp-stl-set-complete-guide/) |
| :-------------------- | :-------------------------------------------- | :------------------------------------------------------- |
| **底层数据结构**      | **拉链法哈希表（Bucket 数组 + 链表节点）**    | 红黑树（平衡二叉搜索树）                                 |
| **平均查找/插删**     | **$O(1)$（最快）**                            | $O(\log n)$                                              |
| **最坏查找/插删**     | **$O(n)$**（极端哈希碰撞退化为单链表）        | 严格保证 **$O(\log n)$**                                 |
| **元素有序性**        | ❌ 无序（不支持 `lower_bound`/`upper_bound`） | ✅ 严格有序，原生支持范围查询与前驱后继                  |
| **迭代器类别**        | **前向只读迭代器**（仅 `++`，无 `rbegin`）    | 双向只读迭代器（支持 `++`/`--` 与 `rbegin`）             |
| **关系运算符**        | 仅支持 `==` / `!=`（无 `<` / `>`）            | 支持全套 `==` `!=` `<` `<=` `>` `>=`                     |
| **自定义类型前提**    | 需提供 **Hash 函数 + `operator==`**           | 仅需提供 **严格弱序 `<`（`Compare`）**                   |
| **扩容/重排失效规则** | rehash 时**迭代器全失效，指针与引用仍有效**   | 插入永不失效                                             |

## Table of contents

---

## 一、类模板声明、拉链哈希桶架构与成员类型

### 1.1 类模板声明与四大模板参数

包含头文件 `<unordered_set>` 即可使用：

```cpp
#include <functional>
#include <unordered_set>

template <
    class Key,                        // key_type / value_type
    class Hash = std::hash<Key>,      // hasher
    class Pred = std::equal_to<Key>,  // key_equal
    class Alloc = std::allocator<Key> // allocator_type
>
class unordered_set;
```

- 与 `std::set` 靠 `Compare` 判定等价不同，`std::unordered_set` 需要两套机制协同：**先用 `Hash` 算出 `std::size_t` 哈希值映射到对应桶，再在桶内用 `Pred`（默认 `operator==`）确认两个键是否真正相等**。

### 1.2 拉链法哈希桶、负载因子与「为什么 rehash 不使引用失效」

因为 C++ 标准要求哈希表必须支持 `bucket()`、`begin(bucket_idx)` 以及 **rehash 时元素引用与指针保持有效**，三大主流 STL 统一采用 **拉链法（Separate Chaining）** 组织底层节点：

```text
桶数组 (bucket_count = 8)                   堆上独立节点（通过单链表串连）
+---+
| 0 | --> [ "Paris" ] --> [ "Tokyo" ] --> null
+---+
| 1 | --> null
+---+
| 2 | --> [ "London" ] --> null
+---+
|...|
+---+
| 7 | --> [ "Beijing" ] --> null
+---+

负载因子: load_factor() = size() / bucket_count()
当 load_factor() > max_load_factor()（默认 1.0）时自动触发 rehash：
  1. 申请更大的新桶数组；
  2. 只重新挂接旧节点的指针（节点自身在堆上纹丝不动！）；
  3. 因此旧迭代器全部失效，但指向已有元素的指针与引用【全部保持有效】！
```

### 1.3 15 个成员类型速查（含桶局部迭代器 `local_iterator`）

| 成员类型                                      | 定义（默认参数下）                    | 说明                                                     |
| :-------------------------------------------- | :------------------------------------ | :------------------------------------------------------- |
| `key_type` / `value_type`                     | `Key`                                 | 键与值同类型（存入后不可修改）                           |
| `hasher`                                      | `Hash`（默认 `std::hash<Key>`）       | 哈希函数对象类型（`hash_function()` 返回）               |
| `key_equal`                                   | `Pred`（默认 `std::equal_to<Key>`）   | 键相等谓词类型（`key_eq()` 返回）                        |
| `allocator_type`                              | `Alloc`（默认 `std::allocator<Key>`） | 空间配置器类型                                           |
| `reference` / `const_reference`               | `Key&` / `const Key&`                 | 元素引用                                                 |
| `pointer` / `const_pointer`                   | `Key*` / `const Key*`                 | 元素指针                                                 |
| `iterator` / `const_iterator`                 | **指向 `const Key` 的前向迭代器**     | 仅支持 `++`，**没有 `--` 与反向迭代器**                  |
| **`local_iterator` / `const_local_iterator`** | **单个桶内的前向只读迭代器**          | 配合 `begin(i)` / `end(i)` 仅遍历第 `i` 号桶内的冲突链表 |
| `size_type` / `difference_type`               | `std::size_t` / `std::ptrdiff_t`      | 长度与差值类型                                           |
| `node_type`                                   | C++17：节点句柄类型                   | `extract()` 返回，用于零分配改键或跨哈希表迁移           |

---

## 二、全量 API 速查与哈希策略：`reserve()` vs `rehash()`

### 2.1 全量成员接口一览

| 分类         | 成员函数                                                                | 平均复杂度      | 说明                                                        |
| :----------- | :---------------------------------------------------------------------- | :-------------- | :---------------------------------------------------------- |
| 构造         | `(constructor)` / `operator=`                                           | $O(n)$          | 支持指定初始桶数、区间、初始化列表与 C++17 CTAD             |
| 容量         | `empty()`、`size()`、`max_size()`                                       | $O(1)$          | 基础容量查询                                                |
| 迭代器       | `begin()`/`end()`、`cbegin()`/`cend()`（含桶重载 `begin(i)`）           | $O(1)$          | 前向只读迭代器（无 `rbegin`/`rend`）                        |
| 查找         | `find(k)`、`count(k)`、`equal_range(k)`、C++20 **`contains(k)`**        | **$O(1)$**      | `count` 返回 0 或 1；判存在首选 C++20 `contains(k)`         |
| 修改         | `insert(...)`、`emplace(...)`、`emplace_hint(...)`                      | **$O(1)$**      | 单元素返回 `std::pair<iterator, bool>`                      |
| 修改         | `erase(pos)`、`erase(key)`、`erase(first, last)`                        | **$O(1)$**      | `erase(pos)` 返回后继有效迭代器；C++20 可用 `std::erase_if` |
| 修改         | `clear()`、`swap(other)`、C++17 `extract()` / `merge()`                 | $O(n)$ / $O(1)$ | `extract` 零分配改键；`merge` 零拷贝跨表合并                |
| **桶接口**   | `bucket_count()`、`max_bucket_count()`、`bucket_size(i)`、`bucket(k)`   | $O(1)$          | 诊断哈希分布均匀度与冲突链长度                              |
| **哈希策略** | `load_factor()`、`max_load_factor()`、**`rehash(n)`**、**`reserve(n)`** | $O(1)$ / $O(n)$ | 调优负载因子与提前预留容量，杜绝中途反复 rehash             |
| 观察器       | `hash_function()`、`key_eq()`、`get_allocator()`                        | $O(1)$          | 获取当前哈希器、相等谓词与配置器                            |

### 2.2 一句话彻底分清 `reserve(n)` 与 `rehash(n)`

- **`s.rehash(n)`**：直接把底层**桶数**设为至少 `n`（若 `n` 小于满足 `max_load_factor` 所需的最小桶数，会按满足负载因子的最小值调整）；
- **`s.reserve(n)`**：告诉容器「我准备放 **`n` 个元素**，请你自动算好需要多少桶（`ceil(n / max_load_factor())`）并一步到位开好，别在我插入中途反复 rehash！」

**工程铁律**：如果插入前大概知道会有 `N` 个元素，务必先写一句 **`s.reserve(N);`**（就像对 `std::vector` 做 `reserve` 一样立竿见影）。

```cpp title="桶状态诊断、reserve 预分配与 C++17 extract/merge 实测"
#include <iostream>
#include <string>
#include <unordered_set>

int main() {
    std::unordered_set<std::string> cities;
    cities.reserve(16); // 一步预留足以容纳 16 个元素的桶数，避免中途 rehash

    for (const char* name : {"Beijing", "Tokyo", "London", "Paris", "Berlin"}) {
        auto [it, ok] = cities.emplace(name);
        (void)it;
        (void)ok;
    }

    std::cout << "size=" << cities.size()
              << ", bucket_count=" << cities.bucket_count()
              << ", load_factor=" << cities.load_factor()
              << ", max_load_factor=" << cities.max_load_factor() << '\n';

    // 查看 "Tokyo" 落在哪一个桶，并用 local_iterator 遍历该桶全部冲突元素
    std::size_t b = cities.bucket("Tokyo");
    std::cout << "bucket #" << b << " (size=" << cities.bucket_size(b) << "): ";
    for (auto lit = cities.cbegin(b); lit != cities.cend(b); ++lit) {
        std::cout << *lit << ' ';
    }
    std::cout << '\n';

    // C++17 extract 零分配改键 + merge 跨表合并
    if (auto nh = cities.extract("Berlin"); !nh.empty()) {
        nh.value() = "Munich";
        cities.insert(std::move(nh));
    }

    std::unordered_set<std::string> more{"Paris", "Rome"};
    cities.merge(more); // "Rome" 零拷贝移入 cities，"Paris" 冲突留在 more
    std::cout << "cities.size=" << cities.size()
              << ", remaining in more=" << more.size() << '\n';
    return 0;
}
```

---

## 三、自定义类型哈希与 C++20 透明异构查找（工程必会）

STL 默认只为内置数值类型、指针、`std::string`、`std::string_view` 等提供了 `std::hash` 特化——**连 `std::pair<int, int>` 都没有默认哈希**！想把自定义结构体放进 `std::unordered_set`，必须同时满足两个条件：

1. **相等比较**：提供 `operator==`（C++20 一行 `bool operator==(const Point&) const = default;` 搞定）或自定义 `KeyEqual`；
2. **高质量哈希函数**：推荐传入独立哈希仿函数（切忌简单写 `h1 ^ h2`——因为 `{3, 3}` 和 `{5, 5}` 异或结果全是 `0`，`{1, 2}` 和 `{2, 1}` 也必然碰撞！）。

此外，从 **C++20** 开始，`std::unordered_set` 终于也像 `std::set` 一样支持 **透明异构查找（Heterogeneous Lookup）**：只要自定义哈希器里声明 `using is_transparent = void;` 且第三模板参数传入 **`std::equal_to<>`**，就能直接拿 `std::string_view` 或 `const char*` 查找 `std::unordered_set<std::string>`，做到 **零临时 `std::string` 堆分配**！

```cpp title="自定义结构体高质量哈希 + C++20 透明哈希零分配查找"
#include <cstddef>
#include <functional>
#include <iostream>
#include <string>
#include <string_view>
#include <unordered_set>

// 1. 自定义结构体 + 高质量哈希组合（仿 boost::hash_combine，告别 h1 ^ h2 碰撞灾区）
struct Point {
    int x;
    int y;
    bool operator==(const Point&) const = default; // C++20 默认逐成员判等
};

struct PointHash {
    std::size_t operator()(const Point& p) const noexcept {
        std::size_t h1 = std::hash<int>{}(p.x);
        std::size_t h2 = std::hash<int>{}(p.y);
        // 黄金比例常数混合 + 位移，彻底打破对称性与相同坐标归零问题
        return h1 ^ (h2 + 0x9e3779b97f4a7c15ULL + (h1 << 6) + (h1 >> 2));
    }
};

// 2. C++20 透明字符串哈希器：允许 string_view / const char* 零堆分配查找 string
struct TransparentStringHash {
    using is_transparent = void; // 关键开关！
    std::size_t operator()(std::string_view sv) const noexcept {
        return std::hash<std::string_view>{}(sv);
    }
};

int main() {
    std::unordered_set<Point, PointHash> visited;
    visited.emplace(1, 2);
    visited.emplace(2, 1);
    visited.emplace(1, 2); // 重复键自动忽略
    std::cout << "visited unique points = " << visited.size()
              << ", contains (2,1)? " << std::boolalpha << visited.contains({2, 1}) << '\n';

    // C++20 异构查找：全程 0 次临时 std::string 构造！
    std::unordered_set<std::string, TransparentStringHash, std::equal_to<>> allowlist{
        "admin", "editor", "viewer"
    };
    std::string_view req_role = "editor";
    std::cout << "role allowed? " << allowlist.contains(req_role) << '\n';
    return 0;
}
```

---

## 四、经典算法实战：$O(n)$ 求解「最长连续序列」

面试经典名题 **最长连续序列（Longest Consecutive Sequence）**：给定一个未排序整数数组，要求在 **严格 $O(n)$ 时间复杂度** 内找出数值连续的最长子序列长度（如果先排序就成了 $O(n \log n)$，不满足要求）。

核心巧思：将全部元素装入 `std::unordered_set<int>`（先 `reserve`），遍历集合中每个数 `x`——**只有当 `x - 1` 不在集合里时（即 `x` 是一段连续序列的真正起点），才不断向右探测 `x + 1, x + 2, ...`**！每个元素最多被外层访问 1 次、被内层延伸访问 1 次，总复杂度严格 $O(n)$：

```cpp title="std::unordered_set 实战：严格 O(n) 求解最长连续序列"
#include <algorithm>
#include <cassert>
#include <iostream>
#include <unordered_set>
#include <vector>

int longest_consecutive(const std::vector<int>& nums) {
    std::unordered_set<int> s;
    s.reserve(nums.size());
    s.insert(nums.begin(), nums.end());

    int best = 0;
    for (int x : s) {
        // 只从连续序列的「最左起点」出发，保证内层 while 总步数严格 <= n
        if (!s.contains(x - 1)) {
            int cur = x;
            while (s.contains(cur + 1)) {
                ++cur;
            }
            best = std::max(best, cur - x + 1);
        }
    }
    return best;
}

int main() {
    std::vector<int> nums{100, 4, 200, 1, 3, 2, 2};
    int ans = longest_consecutive(nums);
    assert(ans == 4); // 连续序列 [1, 2, 3, 4]
    std::cout << "Longest consecutive length = " << ans << '\n';
    return 0;
}
```

---

## 五、实战高频避坑清单与现代 C++ 演进速查

### 5.1 使用 `std::unordered_set` 最容易踩的 4 个高频坑

1. **公网服务或算法竞赛忽视哈希碰撞攻击（Hash DoS）**：
   在 GCC `libstdc++` 中，`std::hash<int>` 的默认实现就是恒等函数 `x -> x`！攻击者只需构造一组对桶数同余的整数，就能把整张哈希表打成一条长链表，查询直接退化为 **$O(n^2)$ 超时或 CPU 100% 瘫痪**。公网暴露接口或防卡常竞赛中，务必配合带启动随机盐（`steady_clock`）的 SplitMix64 自定义哈希函数，或改用最坏 $O(\log n)$ 兜底的 `std::set`。
2. **自定义哈希只写 `h1 ^ h2` 或直接拿 `std::pair` 当键**：
   标准库没有为 `std::pair` 特化 `std::hash`（直接 `std::unordered_set<std::pair<int, int>>` 编译报错）；手写组合哈希务必使用位移 + 黄金比例混合，绝不要裸异或。
3. **插入前忘了 `reserve(N)`，或者把 `rehash(N)` 当 `reserve(N)` 用**：
   按预期元素个数预留空间一律用 **`reserve(N)`**，减少 rehash 带来的整表重链开销。
4. **在 rehash 后复用旧迭代器，或依赖遍历顺序写业务逻辑**：
   - `insert` / `emplace` 触发 rehash 会使**所有迭代器失效**（但已存元素的 `const T*` 和 `const T&` 依然安全有效）；
   - 不同平台、不同插入历史下 `unordered_set` 的遍历顺序完全不可预测，需要确定性输出请改用 `std::set` 或拷进 `std::vector` 排序后再输出。

### 5.2 现代 C++（C++11 ~ C++23）对 `std::unordered_set` 的演进速查

| 标准版本  | 新增特性                                                  | 实用价值                                                       |
| :-------- | :-------------------------------------------------------- | :------------------------------------------------------------- |
| **C++11** | 引入 `<unordered_set>`、哈希桶与负载因子控制接口          | 补齐标准库平均 $O(1)$ 哈希集合空白                             |
| **C++17** | CTAD、`extract()`、`merge()`                              | 支持零堆分配改键与零拷贝跨哈希表合并                           |
| **C++20** | **`contains()`**、**透明哈希异构查找**、`std::erase_if()` | 判存在一行搞定；`string_view` 零分配查 `unordered_set<string>` |
| **C++23** | `insert_range(rg)`、`std::from_range` 构造                | 直接用 Ranges 视图批量建表或插入                               |

---

### 参考资料

- [cplusplus.com — `std::unordered_set` Class Template Reference](https://cplusplus.com/reference/unordered_set/unordered_set/)
- [cplusplus.com — `std::unordered_set::reserve` Reference](https://cplusplus.com/reference/unordered_set/unordered_set/reserve/)
- [cplusplus.com — `std::unordered_set::rehash` Reference](https://cplusplus.com/reference/unordered_set/unordered_set/rehash/)
- [cplusplus.com — `std::unordered_set::load_factor` Reference](https://cplusplus.com/reference/unordered_set/unordered_set/load_factor/)
