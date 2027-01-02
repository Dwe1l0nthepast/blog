---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:06:30Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::unordered_map 速查与实战手册：全量成员函数、try_emplace、透明哈希与抗 Hash DoS"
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
  order: 3
description: 面向日常查阅与实战的 std::unordered_map 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表（含桶接口与哈希策略），逐类详解 operator[]/at/find、C++17 try_emplace/insert_or_assign/extract/merge、reserve 与 load_factor 调优、C++20 透明哈希零分配查找与抗 Hash DoS SplitMix64 哈希，并附 O(n) 前缀和实战模板。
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
class unordered_map;
```

- **底层结构**：**拉链法哈希表**无序唯一键值映射；节点类型为 **`std::pair<const Key, T>`**（键 `first` 只读不可改，值 `second` 可原地修改）。
- **核心复杂度**：按 `Key` 点查 / 插入 / 更新 / 删除**平均 $O(1)$**，极端哈希冲突最坏 $O(n)$。
- **迭代器类别**：前向迭代器（无 `--`、无 `rbegin()`/`rend()`）；**Rehash 会使所有迭代器失效，但指向元素的引用和指针依然 100% 有效**。
- **一句话选型**：日常工程与算法题中绝大多数 `Key → Value` 映射的**默认第一选择**；需要按键排序或 `lower_bound` 范围查选 [`std::map`](/blog/posts/cpp-stl-map-complete-guide/)；允许一键多值选 [`std::unordered_multimap`](/blog/posts/cpp-stl-unordered-multimap-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::unordered_map`](https://cplusplus.com/reference/unordered_map/unordered_map/)，按功能完整列出全部成员与非成员函数。

| 分类         | 函数 / 语法                                              | 返回值                             | 平均复杂度      | 一句话说明                                                      |
| :----------- | :------------------------------------------------------- | :--------------------------------- | :-------------- | :-------------------------------------------------------------- |
| **构造赋值** | `unordered_map(...)` / `operator=`                       | — / `unordered_map&`               | $O(1)$ / $O(n)$ | 默认 / 指定初始桶数与哈希器 / 区间 / 拷贝 / 移动 / 列表构造     |
| **元素访问** | **`um[k]`**（`operator[]`）                              | **`T&`**                           | 均摊 $O(1)$     | **存在返引用；不存在默认构造 `T{}` 插入！**（无 `const` 重载）  |
|              | **`um.at(k)`**                                           | `T&` / `const T&`                  | $O(1)$          | 带存在性检查，键不存在抛 `std::out_of_range`                    |
| **迭代器**   | `begin`/`end`/`cbegin`/`cend`                            | 前向迭代器（`pair<const Key, T>`） | $O(1)$          | 全表遍历（无序；无 `rbegin`/`rend`）                            |
|              | `begin(n)`/`end(n)`/`cbegin(n)`/`cend(n)`                | `local_iterator`                   | $O(1)$          | 遍历第 `n` 号桶冲突链                                           |
| **容量查询** | `empty()` / `size()` / `max_size()`                      | `bool` / `size_type`               | $O(1)$          | 判空 / 当前键值对数 / 理论上限                                  |
| **修改器**   | `insert({k, v})` / `emplace(args...)`                    | **`pair<iterator, bool>`**         | 均摊 $O(1)$     | 键已存在时**不覆盖**旧值                                        |
|              | `insert(hint, kv)` / `emplace_hint(h, ...)`              | `iterator`                         | 均摊 $O(1)$     | 带提示插入                                                      |
|              | `insert(first, last)` / `insert(ilist)`                  | `void`                             | 均摊 $O(k)$     | 批量插入，冲突键忽略                                            |
|              | **`try_emplace(k, v_args...)`**                          | **`pair<iterator, bool>`**         | 均摊 $O(1)$     | **C++17 插入不覆盖首选**：冲突时不构造 `T`、不移动实参          |
|              | **`insert_or_assign(k, v)`**                             | **`pair<iterator, bool>`**         | 均摊 $O(1)$     | **C++17 存在则覆盖首选**：无需 `T` 可默认构造，返回是否新插     |
|              | `erase(pos)` / `erase(f, l)` / `erase(k)`                | `iterator` / `size_type`（0或1）   | 均摊 $O(1)$     | 按迭代器 / 区间 / 键删除                                        |
|              | `clear()` / `swap(other)`                                | `void`                             | $O(n)$ / $O(1)$ | 清空键值对（桶数组常保留）/ $O(1)$ 交换                         |
|              | `extract(k)` / `extract(pos)`                            | `node_type`                        | $O(1)$          | **C++17** 摘下节点，改 `nh.key()` 后零分配插回                  |
|              | `merge(source)`                                          | `void`                             | 均摊 $O(m)$     | **C++17** 零分配搬入不冲突节点                                  |
| **哈希查询** | `find(k)`                                                | `iterator` / `const_iterator`      | $O(1)$          | **只读查找首选**，找不到返回 `end()`                            |
|              | `count(k)` / **`contains(k)`**                           | `0`或`1` / **`bool`**（C++20）     | $O(1)$          | 判存在（C++20 优先用 `contains`）                               |
|              | `equal_range(k)`                                         | `pair<iterator, iterator>`         | $O(1)$          | 最多含 1 个元素的匹配区间（**无 `lower_bound`/`upper_bound`**） |
| **桶与策略** | `bucket_count`/`max_bucket_count`/`bucket_size`/`bucket` | `size_type`                        | $O(1)$ / $O(k)$ | 查询桶数、指定桶冲突长度、键所属桶号                            |
|              | `load_factor`/`max_load_factor`/`rehash`/`reserve`       | `float` / `void`                   | $O(1)$ / $O(n)$ | **批量写入前先 `reserve(N)`**，按需降 `max_load_factor`         |
| **观察器**   | `hash_function()` / `key_eq()` / `get_allocator()`       | 哈希 / 判等 / 配置器               | $O(1)$          | 获取哈希器 / 判等器 / 配置器副本                                |
| **非成员**   | `==` `!=` / `std::swap` / `std::erase_if`                | `bool` / `void` / `size_type`      | $O(n)$ / $O(1)$ | 无序内容判等（**无 `<` 比较！**）/ 交换 / C++20 按条件删除      |

---

## 二、增删查改核心接口对比（何时用哪个？）

| 场景                           | 最佳写法                                    | 注意事项                                                  |
| :----------------------------- | :------------------------------------------ | :-------------------------------------------------------- |
| **只读查值（不修改表）**       | `if (auto it = um.find(k); it != um.end())` | 绝不用 `um[k]`（会静默插入脏项，且不能用于 `const` 引用） |
| **统计计数 / 累加器**          | `++um[k];`                                  | `int` 默认构造为 `0`，简洁直观                            |
| **键缺失必属程序异常**         | `um.at(k)`                                  | 键不存在抛 `std::out_of_range`                            |
| **只插不覆（且避免白构造值）** | `um.try_emplace(k, args...)`                | 键已存在时不动实参（保护 `std::move(unique_ptr)`）        |
| **有则覆写、无则插入**         | `um.insert_or_assign(k, val)`               | `T` 无需默认构造函数；`second` 区分“新插”还是“覆盖”       |
| **遍历全部键值对**             | `for (const auto& [k, v] : um)`             | 切勿漏写 `const Key`（不要手写 `const pair<K, V>&`）      |
| **按条件批量删除**             | `std::erase_if(um, pred)`（C++20）          | 替代手写 `it = um.erase(it)` 循环                         |

---

## 三、C++20 透明哈希、性能调优与抗 Hash DoS（SplitMix64）

### 3.1 `reserve()` 与 `max_load_factor()` 调优

对已知会插入 $N$ 个元素的 `unordered_map`：

```cpp
um.max_load_factor(0.5f);  // 可选：用空间换更短的冲突链
um.reserve(N);             // 一次分配到位，避免多次 Rehash
```

### 3.2 抗 Hash DoS：为整数键加带时间盐的 SplitMix64 哈希

在部分标准库实现中，`std::hash<int>` / `std::hash<uint64_t>` 是简单的恒等映射 `x -> x`。面对外部可控输入或竞赛特殊构造的卡哈希数据（把所有键构造成桶数素数倍），单次查询会从 $O(1)$ 暴跌至 $O(n)$、整体退化为 **$O(n^2)$**。给整数键加上带运行期随机盐的 **SplitMix64** 即可彻底免疫：

```cpp title="try_emplace、C++20 透明哈希与抗 Hash DoS SplitMix64 综合示例"
#include <chrono>
#include <cstdint>
#include <functional>
#include <iostream>
#include <string>
#include <string_view>
#include <unordered_map>

// C++20 字符串透明哈希（string_view / const char* 查询零堆分配）
struct StringHash {
    using is_transparent = void;
    std::size_t operator()(std::string_view sv) const noexcept {
        return std::hash<std::string_view>{}(sv);
    }
};

// 抗 Hash DoS 的 SplitMix64 整数哈希（适合竞赛与公网服务）
struct SafeIntHash {
    static std::uint64_t splitmix64(std::uint64_t x) noexcept {
        x += 0x9e3779b97f4a7c15ULL;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
        x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
        return x ^ (x >> 31);
    }
    std::size_t operator()(std::uint64_t x) const noexcept {
        static const std::uint64_t salt = static_cast<std::uint64_t>(
            std::chrono::steady_clock::now().time_since_epoch().count());
        return static_cast<std::size_t>(splitmix64(x + salt));
    }
};

int main() {
    // 1. C++20 透明查找 + try_emplace + insert_or_assign + extract 改键
    std::unordered_map<std::string, int, StringHash, std::equal_to<>> cfg;
    cfg.reserve(16);
    cfg.try_emplace("timeout", 30);
    cfg.try_emplace("timeout", 99);       // 冲突，不覆盖
    cfg.insert_or_assign("retries", 3);
    cfg.insert_or_assign("retries", 5);   // 覆盖

    std::string_view q = "timeout";
    if (auto it = cfg.find(q); it != cfg.end()) {
        std::cout << q << "=" << it->second << '\n';
    }

    if (auto nh = cfg.extract("retries"); !nh.empty()) {
        nh.key() = "max_retries";
        cfg.insert(std::move(nh));
    }

    // 2. 抗碰撞整数哈希表
    std::unordered_map<std::uint64_t, int, SafeIntHash> safe_cnt;
    safe_cnt.reserve(64);
    safe_cnt[107897ULL] += 1;
    std::cout << "max_retries=" << cfg.at("max_retries")
              << ", safe_cnt=" << safe_cnt[107897ULL] << '\n';
    return 0;
}
```

---

## 四、高频实战：$O(n)$ 前缀和统计「和为 $k$ 的子数组个数」

利用 `std::unordered_map` 记录每个前缀和 `prefix` 迄今出现的次数：遍历到当前前缀和 `prefix` 时，只需均摊 **$O(1)$** 查询 `prefix - k` 之前出现过几次，即可将 $O(n^2)$ 暴力枚举降维至 **$O(n)$**：

```cpp title="前缀和 + std::unordered_map 统计和为 k 的子数组个数（O(n)）"
#include <iostream>
#include <unordered_map>
#include <vector>

int subarray_sum(const std::vector<int>& nums, int k) {
    std::unordered_map<long long, int> freq;
    freq.reserve(nums.size() + 1);
    freq[0] = 1;  // 空前缀和为 0 出现 1 次

    long long prefix = 0;
    int ans = 0;
    for (int x : nums) {
        prefix += x;
        if (auto it = freq.find(prefix - k); it != freq.end()) {
            ans += it->second;  // 只读查找不用 freq[prefix - k]，避免插入大量 0 脏键！
        }
        ++freq[prefix];
    }
    return ans;
}

int main() {
    std::cout << "count = " << subarray_sum({1, 2, 3, -2, 5}, 3) << '\n';  // 4: [1,2], [3], [2,3,-2], [-2,5]
    return 0;
}
```

> [!NOTE]
> 上例查找 `prefix - k` 时特意用 **`freq.find(prefix - k)`** 而非 `ans += freq[prefix - k]`：前者绝不插入无效的 0 计数键，避免把哈希表白白撑大一倍并触发多余 Rehash。

---

## 五、高频避坑速查（`unordered_map` vs `map`）

| 维度 / 坑点                       | 说明与正确做法                                                                                         |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------- |
| **`unordered_map` vs `map`**      | 只需点查优先 `unordered_map`（均摊 $O(1)$）；需排序/范围查/严格最坏 $O(\log n)$ 选 `map`               |
| **只读查键误用 `um[k]`**          | 静默插脏值 + 可能触发 Rehash 使外层迭代器全部失效！只读一律用 `find`/`contains`                        |
| **手写 `for (const pair<K,V>&)`** | 漏掉 `const K` 导致每轮循环深拷贝键；永远写 `for (const auto& [k, v] : um)`                            |
| **未调 `reserve(N)`**             | 多次 Rehash 重建桶数组；已知规模务必先 `um.reserve(N)`                                                 |
| **C++20 透明查 `operator[]`？**   | **注意**：C++20 透明查找仅支持 `find`/`contains`/`count`/`equal_range`，C++26 才扩展到 `operator[]` 等 |

---

## 参考资料

1. [cplusplus.com — `std::unordered_map` 官方参考文档](https://cplusplus.com/reference/unordered_map/unordered_map/)
2. [cplusplus.com — `std::unordered_map::operator[]` 参考](https://cplusplus.com/reference/unordered_map/unordered_map/operator%5B%5D/)
3. [cplusplus.com — `std::unordered_map::reserve` 参考](https://cplusplus.com/reference/unordered_map/unordered_map/reserve/)
4. 本专栏关联篇：[std::map 速查手册](/blog/posts/cpp-stl-map-complete-guide/)、[std::unordered_multimap 速查手册](/blog/posts/cpp-stl-unordered-multimap-complete-guide/)、[std::unordered_set 速查手册](/blog/posts/cpp-stl-unordered-set-complete-guide/)
