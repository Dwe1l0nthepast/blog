---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:55:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::array 速查与实战手册：全量成员函数、元组接口、constexpr 与传参指南"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 现代 C++
  - 内存管理
series:
  name: C++
  group: STL 序列容器
  groupOrder: 3
  order: 2
description: 面向日常查阅与实战的 std::array 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，逐类详解聚合初始化与未清零陷阱、元素访问与编译期越界检查 std::get、8 个迭代器、容量与 0 长度特例、fill 与 O(n) swap、Tuple 协议与结构化绑定、C++20 std::to_array / std::span 传参及栈溢出避坑要点。
---

```cpp
#include <array>

template <class T, std::size_t N>
class array; // C++11 起
```

- **底层结构**：对原生数组 `T _elems[N]` 的零开销聚合体封装（栈上连续存储，不存长度 `N`，`sizeof(std::array<T, N>) == sizeof(T[N])`）。
- **核心复杂度**：随机访问 $O(1)$ · `fill` / `swap` / `move` 均为 $O(n)$ · 不可动态扩容。
- **迭代器类别**：随机访问迭代器（C++20 连续迭代器），支持全部 `<algorithm>` 算法。
- **一句话选型**：编译期定长、体积在几十 KB 以内时，全面取代 C 原生数组 `T[N]`（不退化为指针、支持赋值/比较/结构化绑定）。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::array`](https://cplusplus.com/reference/array/array/)，列出全部成员函数、非成员重载与类模板特化。

| 分类         | 函数 / 语法                    | 返回值                        | 复杂度     | 一句话说明                                               |
| :----------- | :----------------------------- | :---------------------------- | :--------- | :------------------------------------------------------- |
| **初始化**   | `std::array<T, N> a{};`        | —                             | $O(n)$     | 聚合初始化（**不加 `{}` 局部内置类型元素为垃圾值！**）   |
|              | `std::to_array(...)`（C++20）  | `std::array<T, N>`            | $O(n)$     | 自动推导长度，支持从原生数组 / 字符串字面量转换          |
| **元素访问** | `a[i]`                         | `T&` / `const T&`             | $O(1)$     | 极速下标访问，不检查越界（C++17 起 `constexpr`）         |
|              | `a.at(i)`                      | `T&` / `const T&`             | $O(1)$     | **运行期**越界检查，越界抛 `std::out_of_range`           |
|              | `a.front()` / `a.back()`       | `T&` / `const T&`             | $O(1)$     | 首 / 尾元素引用（`N == 0` 时调用为 UB）                  |
|              | `a.data()`                     | `T*` / `const T*`             | $O(1)$     | 底层连续数组首地址，无缝对接 C API                       |
|              | **`std::get<I>(a)`**           | `T&` / `const T&` / `T&&`     | $O(1)$     | **编译期**越界检查，零运行时开销（非成员）               |
| **迭代器**   | `begin()` / `end()`            | `iterator` / `const_iterator` | $O(1)$     | 正向首 / 尾后迭代器（C++17 起 `constexpr`）              |
|              | `cbegin()` / `cend()`          | `const_iterator`              | $O(1)$     | 强制只读正向迭代器                                       |
|              | `rbegin()` / `rend()`          | `reverse_iterator` 等         | $O(1)$     | 反向迭代器                                               |
|              | `crbegin()` / `crend()`        | `const_reverse_iterator`      | $O(1)$     | 强制只读反向迭代器                                       |
| **容量查询** | `size()`                       | `size_type`（恒等于 `N`）     | $O(1)$     | `constexpr noexcept`，编译期常量                         |
|              | `max_size()`                   | `size_type`（恒等于 `N`）     | $O(1)$     | 与 `size()` 恒相等                                       |
|              | `empty()`                      | `bool`                        | $O(1)$     | `constexpr noexcept`，仅 `N == 0` 时返回 `true`          |
| **修改器**   | `a.fill(val)`                  | `void`                        | $O(n)$     | 用 `val` 安全覆写全部 `N` 个元素（C++20 `constexpr`）    |
|              | `a.swap(b)`                    | `void`                        | **$O(n)$** | 逐元素交换（与 `vector` 的 $O(1)$ 不同！迭代器留原对象） |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=`    | `bool`（C++20 `<=>`）         | $O(n)$     | 要求 `T` 和 `N` 完全一致，逐元素 / 字典序比较            |
|              | `std::swap(a, b)`              | `void`                        | $O(n)$     | 等价于 `a.swap(b)`                                       |
| **元组特化** | `std::tuple_size<array<T,N>>`  | `::value == N`                | 编译期     | C++17 简写 `std::tuple_size_v<Arr>`                      |
|              | `std::tuple_element<I, array>` | `::type`（即 `T`）            | 编译期     | C++14 简写 `std::tuple_element_t<I, Arr>`                |

---

## 二、初始化、推导与双花括号详解

- **默认初始化（危险！）**：`std::array<int, 4> a;` —— 作为局部变量时内置类型**不清零**，全为随机垃圾值！
- **值初始化（推荐）**：`std::array<int, 4> a{};` —— 全部清零 `[0, 0, 0, 0]`；
- **部分初始化**：`std::array<int, 4> a{10, 20};` —— 尾部自动补零 `[10, 20, 0, 0]`；
- **直接赋值 / 按值返回**：`b = a;`（C 原生数组做不到！）；
- **C++17 CTAD**：`std::array a{1, 2, 3, 4};` 自动推导为 `std::array<int, 4>`；
- **C++20 `std::to_array`**：`auto a = std::to_array({1, 2, 3});` / `auto s = std::to_array("hi");`（`std::array<char, 3>` 含 `'\0'`）；
- **结构体与二维数组双花括号**：聚合嵌套时外层需要双花括号 `{{ ... }}`（二维 `std::array<std::array<int, 3>, 2>` 在内存中 100% 连续，无任何二次寻址！）。

```cpp title="std::array 全部初始化、推导与二维连续矩阵写法"
#include <array>
#include <iostream>

struct Point {
    int x;
    int y;
};

int main() {
    std::array<int, 4> zeros{};            // [0, 0, 0, 0]
    std::array<int, 4> partial{10, 20};    // [10, 20, 0, 0]
    std::array deduced{1, 2, 3, 4, 5};     // C++17 CTAD -> std::array<int, 5>

    std::array<Point, 2> pts{{{1, 2}, {3, 4}}};
    std::array<std::array<int, 3>, 2> mat{{{1, 2, 3}, {4, 5, 6}}};

#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    auto from_str = std::to_array("hello");        // std::array<char, 6>
    auto typed = std::to_array<double>({1, 2, 3}); // std::array<double, 3>
    std::cout << "from_str=" << from_str.data() << ", typed[1]=" << typed[1] << '\n';
#endif

    std::cout << "zeros[0]=" << zeros[0] << ", partial[1]=" << partial[1]
              << ", deduced.size=" << deduced.size()
              << ", pts[1]=(" << pts[1].x << "," << pts[1].y << ")"
              << ", sizeof(mat)=" << sizeof(mat) << '\n';
    return 0;
}
```

---

## 三、元素访问、迭代器与 0 长度特例详解

### 3.1 元素访问的 3 层安全级别

1. **极速无检查**：`a[i]`、`a.front()`、`a.back()`（越界或 `N == 0` 时 UB）；
2. **运行期检查**：`a.at(i)`（越界抛 `std::out_of_range`）；
3. **编译期零开销检查**：**`std::get<I>(a)`**（`I >= N` 直接编译报错，运行时零成本！）；
4. **C API 互操作**：`a.data()` 返回 `T*`（例如 `std::memcpy(a.data(), src, a.size())`）。

### 3.2 迭代器与 `std::array<T, 0>` 特例

- 拥有全部 8 个随机访问迭代器（`begin`/`end`/`cbegin`/`cend`/`rbegin`/`rend`/`crbegin`/`crend`），直接配合 `std::sort`、`std::accumulate` 等 `<algorithm>` / `<numeric>` 算法；
- **`std::array<T, 0>` 完全合法**（原生 `int a[0]` 在标准 C++ 中非法，允许 `N == 0` 方便模板泛型代码）：此时 `empty() == true`、`size() == 0`、`begin() == end()`、`sizeof >= 1`，但**严禁调用 `front()`/`back()`/`[]` 或解引用 `data()`**。

```cpp title="元素访问、编译期 std::get、C API 交互与算法排序"
#include <algorithm>
#include <array>
#include <cstring>
#include <iostream>
#include <stdexcept>

int main() {
    std::array<int, 4> a{30, 10, 40, 20};
    a[0] = 35;
    std::get<3>(a) = 25; // 编译期检查下标合法性！

    try {
        (void)a.at(10);
    } catch (const std::out_of_range& e) {
        std::cout << "at() caught: " << e.what() << '\n';
    }

    std::sort(a.begin(), a.end());
    std::cout << "sorted: ";
    for (int x : a) std::cout << x << ' ';

    // data() 对接 C 风格 memcpy
    std::array<char, 12> buf{};
    std::memcpy(buf.data(), "Test string", buf.size());
    std::cout << "\nbuf = " << buf.data() << '\n';
    return 0;
}
```

---

## 四、修改器（`fill` / `swap`）与 Tuple 元组协议详解

### 4.1 `fill()` 与 `swap()` 的关键细节

- **`a.fill(val)`**：按类型安全赋值覆写全部 `N` 个元素（比 `std::memset` 安全得多——`memset` 按字节填 `int` 会出错，且破坏 `std::string` 等非平凡对象）；
- **`a.swap(b)` / `std::swap(a, b)`**：时间复杂度为 **$O(n)$**（逐元素交换，不是 `vector` 的 $O(1)$ 指针交换！）；交换后**迭代器/指针/引用均不失效，且仍绑定在原 `array` 对象上**（只是指向地址上的值变了）。同理，`std::move(a)` 也是 $O(n)$。

### 4.2 Tuple 元组协议、结构化绑定与 `constexpr` 查表

`<array>` 特化了 `std::get<I>`、`std::tuple_size`、`std::tuple_element`，因此原生支持 **C++17 结构化绑定** 与 **`std::apply`**；且从 C++17/C++20 起几乎全部接口都是 `constexpr`，可在编译期构建并排序查找表！

```cpp title="fill、swap、结构化绑定、std::apply 与 C++20 编译期排序查表"
#include <algorithm>
#include <array>
#include <iostream>
#include <tuple>

constexpr auto make_sorted_table() {
    std::array<int, 4> t{16, 1, 9, 4};
#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    std::sort(t.begin(), t.end()); // C++20 编译期排序！
#endif
    return t;
}

int main() {
    // 1. fill 与 O(n) swap（验证迭代器地址留原对象）
    std::array<int, 3> a, b;
    a.fill(7);
    b.fill(99);
    int* old_addr = &a[0];
    a.swap(b);
    std::cout << "a[0]=" << a[0] << ", same addr? " << std::boolalpha << (old_addr == &a[0]) << '\n';

    // 2. Tuple 协议、结构化绑定与 std::apply
    static_assert(std::tuple_size_v<decltype(a)> == 3);
    auto& [x, y, z] = a;
    y = 200;
    int sum = std::apply([](int p, int q, int r) { return p + q + r; }, a);
    std::cout << "apply sum = " << sum << ", (a > b)? " << (a > b) << '\n';

    // 3. 编译期查找表
    constexpr auto table = make_sorted_table();
    static_assert(table[0] == 1 && table[3] == 16);
    std::cout << "table: " << table[0] << ' ' << table[3] << '\n';
    return 0;
}
```

---

## 五、函数传参演进与高频避坑速查

### 5.1 把 `std::array` 传给函数的 3 种标准姿势

```cpp title="定长引用、模板参数化与 C++20 std::span（零模板膨胀）"
#include <array>
#include <iostream>
#include <vector>
#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
#include <span>
#endif

// 1. 固定长度：传 const 引用，避免整块深拷贝
int sum_4(const std::array<int, 4>& a) {
    int s = 0;
    for (int x : a) s += x;
    return s;
}

// 2. C++11–17 通用任意长度：模板参数化 N
template <typename T, std::size_t N>
T sum_tpl(const std::array<T, N>& a) {
    T s{};
    for (const auto& x : a) s += x;
    return s;
}

#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
// 3. C++20 终极推荐：std::span 通吃任意长度 array、vector 与原生数组，零模板膨胀！
int sum_span(std::span<const int> data) {
    int s = 0;
    for (int x : data) s += x;
    return s;
}
#endif

int main() {
    std::array<int, 4> a4{1, 2, 3, 4};
    std::array<int, 6> a6{1, 2, 3, 4, 5, 6};
    std::vector<int> v{10, 20};
    std::cout << sum_4(a4) << ", " << sum_tpl(a6);
#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    std::cout << ", span=" << sum_span(a4) << '/' << sum_span(a6) << '/' << sum_span(v);
#endif
    std::cout << '\n';
    return 0;
}
```

### 5.2 成员类型、迭代器失效与高频避坑

- **11 个成员类型（无 `allocator_type`）**：`value_type`、`reference`、`const_reference`、`pointer`、`const_pointer`、`iterator`、`const_iterator`、`reverse_iterator`、`const_reverse_iterator`、`size_type`、`difference_type`；
- **迭代器失效**：`std::array` 生命周期内永不重分配，**所有操作（含 `fill` 和 `swap`）均不使任何迭代器、指针或引用失效**；
- **高频 4 坑**：
  1. **超大 `std::array` 放局部变量导致栈溢出**：Windows 默认栈仅 1 MB，大数组请改用 [`std::vector`](/blog/posts/cpp-stl-vector-complete-guide/)；
  2. **局部声明漏写 `{}`**：`std::array<int, 5> a;` 内置类型不清零，一律写 `std::array<int, 5> a{};`；
  3. **习惯性按值传大 `std::array`**：它不会退化成指针，按值传会整块拷贝，请传 `const&` 或 `std::span`；
  4. **误以为 `swap` / `std::move` 是 $O(1)$**：两者都是 $O(n)$ 逐元素操作。

### 参考资料

- [cplusplus.com — `std::array` Class Template Reference](https://cplusplus.com/reference/array/array/)
- [cplusplus.com — `std::get (array)` Reference](https://cplusplus.com/reference/array/array/get/)
- [cplusplus.com — `std::tuple_size<array>` Reference](https://cplusplus.com/reference/array/array/tuple_size/)
- [cplusplus.com — `std::tuple_element<array>` Reference](https://cplusplus.com/reference/array/array/tuple_element/)
