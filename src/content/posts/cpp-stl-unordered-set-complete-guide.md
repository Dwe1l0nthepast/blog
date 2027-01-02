---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:06:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::unordered_set 速查与实战手册：全量成员函数、桶与负载策略、自定义哈希与透明查找"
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
description: 面向日常查阅与实战的 std::unordered_set 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表（含桶接口与哈希策略），逐类详解构造/增删/查询、reserve 与 rehash 区别、自定义结构体哈希组合、C++20 透明哈希零分配查找与 Rehash 迭代器失效规则，并附 O(n) 最长连续序列模板。
---

```cpp
#include <unordered_set>

template <
    class Key,
    class Hash  = std::hash<Key>,
    class Pred  = std::equal_to<Key>,
    class Alloc = std::allocator<Key>
>
class unordered_set;
```

- **底层结构**：**拉链法哈希表（Separate Chaining Hash Table）**，桶数组存链表头指针，元素独立节点存堆上；**无序且键唯一**，存入后全程只读（`const`）。
- **核心复杂度**：查找 / 插入 / 删除**平均 $O(1)$**，极端哈希冲突退化为最坏 $O(n)$。
- **迭代器类别**：**前向迭代器**（仅支持 `++`，**无 `--`、无 `rbegin()`/`rend()`**）；支持桶内局部迭代器 `begin(i)`/`end(i)`。
- **一句话选型**：只需**去重与极致点查**（不需要排序和范围查询）时的第一选择；需要有序、`lower_bound` 或怕最坏退化时选 [`std::set`](/blog/posts/cpp-stl-set-complete-guide/)；允许重复选 [`std::unordered_multiset`](/blog/posts/cpp-stl-unordered-multiset-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::unordered_set`](https://cplusplus.com/reference/unordered_set/unordered_set/)，完整汇总含桶接口与哈希策略在内的全部常用函数。

| 分类         | 函数 / 语法                                        | 返回值                         | 平均 / 最坏复杂度    | 一句话说明                                                        |
| :----------- | :------------------------------------------------- | :----------------------------- | :------------------- | :---------------------------------------------------------------- |
| **构造赋值** | `unordered_set(...)`                               | —                              | $O(1)$ / $O(n)$      | 默认 / 指定初始桶数与哈希函数 / 区间 / 拷贝 / 移动 / 列表构造     |
|              | `operator=`                                        | `unordered_set&`               | $O(n)$ / $O(1)$      | 拷贝 / 移动 / 初始化列表赋值                                      |
| **迭代器**   | `begin()` / `end()` / `cbegin()` / `cend()`        | 只读**前向**迭代器             | $O(1)$               | 遍历全表（顺序不定；**无 `rbegin`/`rend`**）                      |
|              | `begin(n)` / `end(n)` / `cbegin(n)` / `cend(n)`    | `local_iterator`（只读）       | $O(1)$               | 仅遍历第 `n` 号桶内的冲突链                                       |
| **容量查询** | `empty()` / `size()` / `max_size()`                | `bool` / `size_type`           | $O(1)$               | 判空 / 当前元素数 / 理论上限                                      |
| **修改器**   | `insert(val)` / `emplace(args...)`                 | **`pair<iterator, bool>`**     | $O(1)$ / $O(n)$      | 单元素插入，`second` 指示是否新插成功                             |
|              | `insert(hint, val)` / `emplace_hint(h, ...)`       | `iterator`                     | $O(1)$ / $O(n)$      | 带提示插入（接口兼容，通常无显著加速）                            |
|              | `insert(first, last)` / `insert(ilist)`            | `void`                         | $O(k)$ / $O(k(n+k))$ | 批量插入，重复键自动忽略                                          |
|              | `erase(pos)` / `erase(first, last)`                | `iterator`（被删后继）         | $O(1)$ / $O(k)$      | 按迭代器删单个或区间                                              |
|              | `erase(key)`                                       | `size_type`（`0` 或 `1`）      | $O(1)$ / $O(n)$      | 按键删除                                                          |
|              | `clear()` / `swap(other)`                          | `void`                         | $O(n)$ / **$O(1)$**  | 清空元素（桶数组通常保留）/ 交换表头                              |
|              | `extract(key)` / `extract(pos)`                    | `node_type`                    | $O(1)$ / $O(n)$      | **C++17** 零堆分配摘下节点原地改值后再插回                        |
|              | `merge(source)`                                    | `void`                         | 均摊 $O(m)$          | **C++17** 零分配搬入不重复节点                                    |
| **哈希查询** | `find(key)`                                        | `iterator` / `const_iterator`  | $O(1)$ / $O(n)$      | 等值点查，未找到返回 `end()`                                      |
|              | `count(key)` / **`contains(key)`**                 | `0`或`1` / **`bool`**（C++20） | $O(1)$ / $O(n)$      | 判存在（C++20 优先用 `contains`）                                 |
|              | `equal_range(key)`                                 | `pair<iterator, iterator>`     | $O(1)$ / $O(n)$      | 返回匹配该键的区间（唯一集合至多 1 个元素；**无 `lower_bound`**） |
| **桶接口**   | `bucket_count()` / `max_bucket_count()`            | `size_type`                    | $O(1)$               | 当前桶数组槽位数 / 理论最大桶数                                   |
|              | `bucket_size(n)`                                   | `size_type`                    | $O(k)$               | 第 `n` 号桶当前挂了几个冲突节点                                   |
|              | `bucket(key)`                                      | `size_type`                    | $O(1)$               | 计算 `key` 落入的桶编号 `[0, bucket_count())`                     |
| **哈希策略** | `load_factor()`                                    | `float`                        | $O(1)$               | 当前负载因子 $\text{size}() / \text{bucket\_count}()$             |
|              | `max_load_factor()` / `max_load_factor(z)`         | `float` / `void`               | $O(1)$               | 读取或设置最大负载因子阈值（默认 **`1.0f`**）                     |
|              | **`rehash(n)`**                                    | `void`                         | $O(n)$               | 将**桶数**调整为 $\ge n$（且满足负载因子）                        |
|              | **`reserve(n)`**                                   | `void`                         | $O(n)$               | 为即将存入的 **`n` 个元素**预分配足够桶数（**性能调优首选**）     |
| **观察器**   | `hash_function()` / `key_eq()` / `get_allocator()` | 哈希器 / 判等器 / 配置器       | $O(1)$               | 获取当前哈希对象、判等对象或配置器副本                            |
| **非成员**   | **`==` `!=`** / `std::swap`                        | `bool` / `void`                | 均摊 $O(n)$ / $O(1)$ | 集合内容判等（**无 `<` `<=` `>` `>=`！**）                        |
|              | `std::erase_if(us, pred)`                          | `size_type`                    | $O(n)$               | **C++20** 一行按条件删除                                          |

---

## 二、桶接口与哈希策略详解（`reserve` vs `rehash`）

这是无序容器最常翻查、也最容易用混的一组函数：

- **`load_factor()`**：当前平均每桶元素数 = `size() / bucket_count()`。一旦插入后超过 `max_load_factor()`（默认 `1.0f`），容器自动扩容桶数组并重新挂链（**Rehash**）；
- **`reserve(n)` vs `rehash(b)`**：
  - **`us.reserve(n)`** 面向 **元素个数** —— 自动调用 `rehash(std::ceil(n / max_load_factor()))`，保证后续插入 `n` 个元素绝不触发 Rehash；**已知数据规模时务必先调 `reserve(N)`**；
  - **`us.rehash(b)`** 面向 **桶数量** —— 直接请求至少 `b` 个桶；`us.rehash(0)` 可请求收缩多余空桶。

> [!TIP]
> **降冲突提速组合拳**：对性能敏感的查找表，可先 `us.max_load_factor(0.5f);` 再 `us.reserve(N);`（注意顺序：先调低 `max_load_factor`，再 `reserve` 才会按新阈值多留一倍桶！）。

---

## 三、自定义类型哈希与 C++20 透明异构查找

### 3.1 自定义结构体放进 `unordered_set` 的两大要求

1. **相等判断**：重载 `operator==`（C++20 可直接写 `bool operator==(const Point&) const = default;`）或提供 `Pred`；
2. **哈希函数**：编写仿函数 `struct PointHash`（**严禁直接写 `h1 ^ h2`**！因为 `(a, a)` 全部异或为 `0`，`(x, y)` 与 `(y, x)` 也会 100% 撞桶）。推荐使用黄金比例混合公式：

```cpp
h1 ^= h2 + 0x9e3779b97f4a7c15ULL + (h1 << 6) + (h1 >> 2);
```

### 3.2 C++20 透明哈希：零堆分配用 `string_view` 查 `unordered_set<string>`

在 C++20 中，只要同时满足 **① 自定义 `Hash` 内定义 `using is_transparent = void;` 且重载所有目标类型；② 第 3 模板参数设为 `std::equal_to<>`**，即可在 `find` / `contains` / `count` / `equal_range` 中传入 `std::string_view` 或 `const char*` 而**不构造临时 `std::string`**：

```cpp title="自定义结构体哈希、reserve 调优与 C++20 透明查找全示例"
#include <cstddef>
#include <functional>
#include <iostream>
#include <string>
#include <string_view>
#include <unordered_set>

struct Point {
    int x;
    int y;
    bool operator==(const Point&) const = default;  // C++20 默认逐成员判等
};

struct PointHash {
    std::size_t operator()(const Point& p) const noexcept {
        std::size_t h1 = std::hash<int>{}(p.x);
        std::size_t h2 = std::hash<int>{}(p.y);
        return h1 ^ (h2 + 0x9e3779b97f4a7c15ULL + (h1 << 6) + (h1 >> 2));
    }
};

struct StringHash {
    using is_transparent = void;  // C++20 透明查找开关
    std::size_t operator()(std::string_view sv) const noexcept {
        return std::hash<std::string_view>{}(sv);
    }
};

int main() {
    // 1. 自定义结构体 + reserve 预留 + 桶状态观察
    std::unordered_set<Point, PointHash> pts;
    pts.max_load_factor(0.5f);
    pts.reserve(16);
    pts.emplace(1, 2);
    pts.emplace(2, 1);  // 与 (1, 2) 不会因对称异或而碰撞
    std::cout << "pts.size=" << pts.size()
              << ", buckets=" << pts.bucket_count()
              << ", load=" << pts.load_factor() << '\n';

    // 2. C++20 透明查找（用 string_view / const char* 零堆分配查询）
    std::unordered_set<std::string, StringHash, std::equal_to<>> dict{"alpha", "beta"};
    std::string_view sv = "alpha";
    std::cout << "contains alpha: " << dict.contains(sv) << '\n';

    // 3. C++20 std::erase_if
    std::erase_if(dict, [](const std::string& s) { return s.size() == 4; });
    std::cout << "after erase_if, dict.size=" << dict.size() << '\n';
    return 0;
}
```

---

## 四、拉链哈希模型与 Rehash 迭代器失效铁律

```
桶数组 (buckets):
  [0] ──▶ [ Node(10) ] ──▶ [ Node(26) ] ──▶ nullptr
  [1] ──▶ nullptr
  [2] ──▶ [ Node(18) ] ──▶ nullptr
```

标准对无序容器做出了极为独特的**节点稳定性承诺**：

| 操作                                            | 迭代器失效情况         | 元素引用 / 指针失效情况                                           |
| :---------------------------------------------- | :--------------------- | :---------------------------------------------------------------- |
| `insert` 未触发 Rehash                          | 全部有效               | 全部有效                                                          |
| **`insert` / `rehash` / `reserve` 触发 Rehash** | **全部迭代器失效！**   | **✅ 全部元素引用与指针依然有效！**（仅改链表指向，不搬节点内存） |
| `erase`                                         | 仅被删节点失效         | 仅被删节点失效                                                    |
| `clear`                                         | 全部失效（除 `end()`） | 全部失效                                                          |

---

## 五、高频实战：$O(n)$ 最长连续序列

将数组去重后装入预留容量的 `std::unordered_set`，仅当 `x - 1` 不存在（说明 `x` 是某段连续序列的真正起点）时才向后 `++cur` 扩展；每个元素至多被访问两次，总时间严格均摊 **$O(n)$**：

```cpp title="std::unordered_set O(n) 最长连续序列"
#include <algorithm>
#include <iostream>
#include <unordered_set>
#include <vector>

int longest_consecutive(const std::vector<int>& nums) {
    std::unordered_set<int> s;
    s.reserve(nums.size());
    for (int x : nums) s.insert(x);

    int best = 0;
    for (int x : s) {
        if (!s.contains(x - 1)) {  // 只从连续段起点开始计数
            int cur = x;
            while (s.contains(cur + 1)) ++cur;
            best = std::max(best, cur - x + 1);
        }
    }
    return best;
}

int main() {
    std::cout << "longest = " << longest_consecutive({100, 4, 200, 1, 3, 2}) << '\n';  // 4
    return 0;
}
```

---

## 六、高频避坑速查

| 坑点                                    | 说明与正确做法                                                                  |
| :-------------------------------------- | :------------------------------------------------------------------------------ |
| **手写 `h1 ^ h2` 组合哈希**             | 对称值与相等值大量撞桶；改用 `0x9e3779b97f4a7c15ULL` 混合或 SplitMix64          |
| **把 `reserve(n)` 和 `rehash(n)` 搞反** | `reserve` 传**元素数**，`rehash` 传**桶数**；日常预分配一律用 `reserve`         |
| **依赖遍历顺序**                        | 无序且每次 Rehash 后顺序都会变化；需稳定序用 `std::set`                         |
| **面向不可信外部整数输入（Hash DoS）**  | libstdc++ 默认整数哈希常为恒等映射，易被卡成 $O(n^2)$；加随机盐 SplitMix64 哈希 |

---

## 参考资料

1. [cplusplus.com — `std::unordered_set` 官方参考文档](https://cplusplus.com/reference/unordered_set/unordered_set/)
2. [cplusplus.com — `std::unordered_set::reserve` 参考](https://cplusplus.com/reference/unordered_set/unordered_set/reserve/)
3. [cplusplus.com — `std::unordered_set::rehash` 参考](https://cplusplus.com/reference/unordered_set/unordered_set/rehash/)
4. 本专栏关联篇：[std::set 速查手册](/blog/posts/cpp-stl-set-complete-guide/)、[std::unordered_multiset 速查手册](/blog/posts/cpp-stl-unordered-multiset-complete-guide/)、[std::unordered_map 速查手册](/blog/posts/cpp-stl-unordered-map-complete-guide/)
