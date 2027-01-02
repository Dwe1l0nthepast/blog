---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:16:00Z
title: "C++ STL std::pair 完全教程：构造与 make_pair 陷阱、piecewise_construct、元组协议结构化绑定与区间合并实战"
featured: false
draft: false
tags:
  - C++
  - STL
  - 现代 C++
  - 模板编程
  - 数据结构
series:
  name: C++
  group: STL 通用工具
  groupOrder: 7
  order: 1
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透通用二元组 std::pair：从 <utility> 模板定义、值初始化与跨类型隐式转换讲起，彻底厘清 std::make_pair 显式传模板参数的经典编译坑、C++17 CTAD、piecewise_construct 零拷贝分段原地构造、字典序比较、C++14 按类型 std::get<T> 与结构化绑定，最后以区间合并实战与避坑清单收尾。
---

在前面 16 篇 STL 容器教程里，有一个「万能粘合剂」几乎无处不在：`std::map` / `std::unordered_map` 存的节点类型是 `std::pair<const Key, T>`，`std::set::insert` 返回 `std::pair<iterator, bool>`，`equal_range` 返回 `std::pair<iterator, iterator>`，连 Dijkstra 最短路里的小顶堆元素都习惯写成 `std::pair<int, int>`——它就是定义在头文件 `<utility>` 中的 **`std::pair`**。

对照 [cplusplus.com 的 `std::pair` 参考文档](https://cplusplus.com/reference/utility/pair/)，它的设计极为精炼：**将任意两个（可不同类型）的值打包成一个轻量级结构体，通过公有成员 `first` 和 `second` 直接访问，并完整支持 Tuple 元组协议与字典序比较**。

先看一张横向选型表，明确 **`std::pair`**、`std::tuple` 与 **自定义 `struct`** 的合理边界：

| 对比维度                 | **`std::pair<T1, T2>`**                | `std::tuple<Ts...>`       | 自定义具名 `struct`                  |
| :----------------------- | :------------------------------------- | :------------------------ | :----------------------------------- |
| **元素个数**             | 固定 **2 个**                          | 任意 $0 \sim N$ 个        | 任意个数                             |
| **访问方式**             | `.first` / `.second`、结构化绑定       | `std::get<I>`、结构化绑定 | **语义化字段名**（如 `.user_id`）    |
| **比较运算符**           | ✅ 自带字典序 `==` / `<` / `<=>`       | ✅ 自带字典序             | 需手动定义（C++20 可 `= default`）   |
| **默认哈希 `std::hash`** | ❌ **无默认特化**                      | ❌ 无默认特化             | 需自定义                             |
| **最佳使用场景**         | STL 交互、函数短小双返回值、临时二元键 | 泛型可变参模板打包        | **对外 API、业务模型与长期维护代码** |

## Table of contents

---

## 一、类模板结构、成员类型与值初始化细节

### 1.1 模板定义与公有成员

包含头文件 `<utility>` 即可使用（许多容器头文件会间接包含它，但工程规范建议**显式 `#include <utility>`**）：

```cpp
#include <utility>

template <class T1, class T2>
struct pair {
    using first_type = T1;
    using second_type = T2;

    T1 first;
    T2 second;
    // 构造函数、operator=、swap ...
};
```

### 1.2 两个容易忽略却非常实用的细节

1. **默认构造会执行「值初始化（Zero-initialization）」**：
   与局部 `std::array<int, 2> a;` 留下随机垃圾值不同，**`std::pair<int, double> p;` 会保证把 `first` 初始化为 `0`、`second` 初始化为 `0.0`**（因为默认构造函数等价于 `first(), second()`）。
2. **支持跨类型隐式转换构造**：
   只要 `U` 能隐式转换为 `T1` 且 `V` 能隐式转换为 `T2`，`std::pair<U, V>` 就能直接构造或赋值给 `std::pair<T1, T2>`——比如 `std::pair<int, const char*>` 可以直接转成 `std::pair<const int, std::string>`，这正是 `map.insert(std::make_pair(1, "hi"))` 丝滑运行的原因。

---

## 二、构造全家桶：`make_pair` 陷阱、CTAD 与 `piecewise_construct`

### 2.1 创建 `std::pair` 的 5 种写法与演进

1. **默认构造**：`std::pair<int, double> p1;` → `{0, 0.0}`；
2. **直接构造 / 花括号列表构造**：`std::pair<int, std::string> p2{1, "cpp"};`；
3. **`std::make_pair(a, b)`（C++98 ~ C++14 主力）**：自动推导类型并做退化（`const char[4]` 退化为 `const char*`），支持用 `std::ref(x)` 显式构造带引用的 `pair<T&, ...>`；
4. **C++17 CTAD（类模板参数推导）**：直接写 **`std::pair p{42, 3.14};`** 自动推导出 `std::pair<int, double>`，日常几乎可以取代 `std::make_pair`；
5. **`std::piecewise_construct` 分段原地构造（C++11 进阶王牌）**：当 `first` 和 `second` **各自都需要多个构造参数**，甚至其中有**不可拷贝、不可移动类型**（如 `std::mutex`）时，用 `std::piecewise_construct` 配合 `std::forward_as_tuple(...)` 把两组参数直接原地转发给两个成员的构造函数，全程 **零临时对象、零拷贝、零移动**！

> [!WARNING]
> **C++11 起关于 `std::make_pair` 的著名编译陷阱**：
> 千万不要给 `std::make_pair` 显式写模板参数，例如 `std::make_pair<int, double>(x, y)`！
> C++11 后 `make_pair` 的签名改为转发引用 `template <class T1, class T2> pair<V1, V2> make_pair(T1&&, T2&&)`——一旦你手动写死了 `<int, double>`，参数就会从「万能引用」变成「硬性右值引用 `int&&`」，传左值变量 `x` 直接编译报错！
> **正确做法**：要么省略模板参数写 `std::make_pair(x, y)`，要么直接写构造函数 `std::pair<int, double>(x, y)` 或 C++17 的 `std::pair{x, y}`。

```cpp title="std::pair 构造全家桶：CTAD、make_pair + std::ref 与 piecewise_construct 零拷贝分段构造"
#include <functional>
#include <iostream>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

int main() {
    // 1. 默认值初始化 -> {0, 0.0}
    std::pair<int, double> p_default;
    std::cout << "default: (" << p_default.first << ", " << p_default.second << ")\n";

    // 2. C++17 CTAD 自动推导为 std::pair<int, double>
    std::pair p_ctad{42, 3.14};

    // 3. make_pair + std::ref：构造包含引用的 std::pair<int&, int>
    int counter = 10;
    auto p_ref = std::make_pair(std::ref(counter), 99);
    p_ref.first += 5; // 直接修改外部变量 counter -> 15！
    std::cout << "after p_ref modify, counter = " << counter << '\n';

    // 4. 跨类型隐式转换构造
    std::pair<double, double> p_conv(p_ctad);
    std::cout << "converted: (" << p_conv.first << ", " << p_conv.second << ")\n";

    // 5. piecewise_construct + forward_as_tuple：零临时对象分段原地构造两个多参成员！
    std::pair<std::string, std::vector<int>> p_piece(
        std::piecewise_construct,
        std::forward_as_tuple(5, 'A'),  // 直接原地调用 std::string(5, 'A') -> "AAAAA"
        std::forward_as_tuple(3, 10)    // 直接原地调用 std::vector<int>(3, 10) -> [10, 10, 10]
    );
    std::cout << "piecewise: first=" << p_piece.first
              << ", second.size()=" << p_piece.second.size()
              << ", second[0]=" << p_piece.second[0] << '\n';
    return 0;
}
```

---

## 三、全量操作速查：比较、交换与 Tuple 元组协议

### 3.1 成员与非成员函数全景表

| 接口                                      | 引入版本  | 核心作用                                                           |
| :---------------------------------------- | :-------- | :----------------------------------------------------------------- |
| `p1 = p2`                                 | C++98     | 拷贝/移动赋值，支持兼容跨类型 `pair<U, V>` 赋值                    |
| `p1.swap(p2)` / `std::swap(p1, p2)`       | C++11     | 逐成员交换 `first` 与 `second`（C++20 支持 `constexpr`）           |
| `==` `!=` `<` `<=` `>` `>=` / C++20 `<=>` | C++98     | **字典序比较**：先比 `first`，相等时再比 `second`                  |
| **`std::get<0>(p)` / `std::get<1>(p)`**   | C++11     | Tuple 协议按编译期下标取引用（越界如 `get<2>` 直接编译报错）       |
| **`std::get<T>(p)`**                      | **C++14** | Tuple 协议**按类型取引用**（仅当 `T1` 与 `T2` 类型不同时可用！）   |
| `std::tuple_size<pair<T1, T2>>`           | C++11     | 编译期常量 `value == 2`（C++17 简写 `std::tuple_size_v<P>`）       |
| `std::tuple_element<I, pair<T1, T2>>`     | C++11     | 编译期获取第 `I` 项类型（C++14 简写 `std::tuple_element_t<I, P>`） |
| `std::tie(a, b) = p`                      | C++11     | 解包赋值到已有变量，配合 `std::ignore` 忽略不需要的那一项          |
| **`auto [a, b] = p;`**                    | **C++17** | **结构化绑定（Structured Bindings）**，现代 C++ 解包 `pair` 首选   |

```cpp title="字典序比较、std::get<I>/<T>、std::tie 与 C++17 结构化绑定全演示"
#include <iostream>
#include <string>
#include <tuple>
#include <type_traits>
#include <utility>

int main() {
    using Record = std::pair<int, std::string>;
    Record r1{10, "apple"};
    Record r2{10, "banana"};

    // 1. 字典序比较：first 相等 (10 == 10)，继续比较 second ("apple" < "banana")
    std::cout << std::boolalpha << "(r1 < r2): " << (r1 < r2) << '\n';

    // 2. Tuple 编译期反射特性
    static_assert(std::tuple_size_v<Record> == 2);
    static_assert(std::is_same_v<std::tuple_element_t<1, Record>, std::string>);

    // 3. C++11 按下标 std::get<I> 与 C++14 按类型 std::get<T>（要求 T1 != T2）
    std::get<0>(r1) = 20;
    std::get<std::string>(r1) += "_pie"; // T1(int) != T2(string)，可按类型直取！

    // 4. C++11 std::tie 解包到已有变量，并用 std::ignore 丢弃不需要的成员
    std::string dessert;
    std::tie(std::ignore, dessert) = r1;

    // 5. C++17 结构化绑定（值解包或引用原地修改）
    auto& [id, label] = r1;
    id += 1;
    std::cout << "dessert=" << dessert << ", r1=(" << r1.first << ", " << label << ")\n";
    return 0;
}
```

---

## 四、经典实战：函数多返回值与「零比较器」区间合并

### 4.1 函数轻量级双返回值 + 字典序区间合并

在算法与工具函数里，`std::pair` 最省心的两个场景是：

1. **函数返回一对关联结果**（配合 C++17 结构化绑定 `auto [min_v, max_v] = ...;`），无需写一堆容易搞混顺序的输出指针参数；
2. **配合 `std::sort` 做字典序排序**——例如经典面试题 **合并重叠区间（Merge Intervals）**，把区间存成 `std::pair<int, int>`，直接调用 `std::sort(intervals.begin(), intervals.end())` 就天然按「起点升序、起点相同按终点升序」排得明明白白，连比较器都不用写！

```cpp title="std::pair 实战：函数双返回值 + 利用天然字典序 O(n log n) 合并重叠区间"
#include <algorithm>
#include <cassert>
#include <iostream>
#include <utility>
#include <vector>

// 实战 1：返回数组最小值与最大值（直接 return {lo, hi};）
std::pair<int, int> min_max_val(const std::vector<int>& nums) {
    int lo = nums[0], hi = nums[0];
    for (int x : nums) {
        if (x < lo) lo = x;
        if (x > hi) hi = x;
    }
    return {lo, hi};
}

// 实战 2：合并重叠闭区间（利用 std::pair 天然字典序，零自定义比较器！）
std::vector<std::pair<int, int>> merge_intervals(std::vector<std::pair<int, int>> intervals) {
    if (intervals.empty()) return {};
    std::sort(intervals.begin(), intervals.end()); // 自动按 first 升序、second 升序

    std::vector<std::pair<int, int>> merged;
    merged.push_back(intervals[0]);

    for (std::size_t i = 1; i < intervals.size(); ++i) {
        auto [start, end] = intervals[i];
        if (start <= merged.back().second) {
            merged.back().second = std::max(merged.back().second, end);
        } else {
            merged.emplace_back(start, end);
        }
    }
    return merged;
}

int main() {
    auto [lo, hi] = min_max_val({7, -3, 19, 4, 12});
    assert(lo == -3 && hi == 19);

    auto res = merge_intervals({{8, 10}, {1, 3}, {2, 6}, {15, 18}});
    std::vector<std::pair<int, int>> expected{{1, 6}, {8, 10}, {15, 18}};
    assert(res == expected);

    std::cout << "min=" << lo << ", max=" << hi << ", merged intervals: ";
    for (auto [s, e] : res) std::cout << '[' << s << ',' << e << "] ";
    std::cout << '\n';
    return 0;
}
```

---

## 五、实战高频避坑清单与现代 C++ 演进速查

### 5.1 使用 `std::pair` 最容易踩的 4 个高频坑

1. **给 `std::make_pair` 显式写模板参数 `std::make_pair<int, int>(a, b)`**：
   C++11+ 传左值直接编译报错！改用 `std::make_pair(a, b)`、`std::pair<int, int>(a, b)` 或 C++17 `std::pair{a, b}`。
2. **直接把 `std::pair<int, int>` 塞进 `std::unordered_set` / `std::unordered_map` 当键**：
   标准库没有为 `std::pair` 特化 `std::hash`，会直接编译失败！要么换用红黑树 `std::set` / `std::map`（`pair` 天然支持 `<`），要么自写哈希仿函数（参考 [`std::unordered_set` 教程](/blog/posts/cpp-stl-unordered-set-complete-guide/)）。
3. **在 `std::map` 遍历里忘了 `const Key`**：
   写 `for (const std::pair<std::string, int>& p : mp)` 会因为缺少 `const std::string` 触发整表静默拷贝——永远写 **`for (const auto& [k, v] : mp)`**！
4. **在公共业务 API 中滥用 `std::pair` 或套娃 `pair<int, pair<int, int>>`**：
   调用方看到 `.first` / `.second.first` 完全不知道代表什么业务含义，极易写反参数。一旦走出局部算法或标准库交互，**宁可多写 4 行定义一个具名 `struct`**（如 `struct UserResult { bool ok; int user_id; };`），可读性直接上升一个维度！

### 5.2 现代 C++（C++11 ~ C++23）对 `std::pair` 的演进速查

| 标准版本  | 新增特性                                            | 实用价值                                                   |
| :-------- | :-------------------------------------------------- | :--------------------------------------------------------- |
| **C++11** | 移动语义、`piecewise_construct`、Tuple 协议、`swap` | 零拷贝分段构造复杂成员；接入 `std::get<I>` 与 `std::tie`   |
| **C++14** | 全面 `constexpr` 化、按类型 `std::get<T>(p)`        | 支持编译期常量运算，异构 `pair` 可直接按类型安全取值       |
| **C++17** | CTAD（`std::pair p{a, b}`）与结构化绑定             | 彻底解放 `make_pair` 冗余写法，`auto [k, v] = p;` 极简解包 |
| **C++20** | `constexpr swap`、三路比较 `<=>`                    | 编译期支持交换与统一三路比较                               |
| **C++23** | 代理引用 `const` 赋值与交换支持                     | 完美兼容 C++23 `std::views::zip` 等 Ranges 代理引用视图    |

---

### 参考资料

- [cplusplus.com — `std::pair` Class Template Reference](https://cplusplus.com/reference/utility/pair/)
- [cplusplus.com — `std::make_pair` Reference](https://cplusplus.com/reference/utility/make_pair/)
- [cplusplus.com — `std::piecewise_construct` Reference](https://cplusplus.com/reference/utility/piecewise_construct/)
- [cplusplus.com — `std::get (pair)` Reference](https://cplusplus.com/reference/utility/pair/get/)
