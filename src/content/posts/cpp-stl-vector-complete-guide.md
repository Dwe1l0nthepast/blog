---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:45:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::vector 速查与实战手册：全量成员函数、重载签名、扩容机制与避坑指南"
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
  order: 1
description: 面向日常查阅与实战的 std::vector 完整中文函数手册：开篇提供全量成员函数一图速查表，逐类详解构造/赋值、8 个迭代器、容量体系（size/capacity/resize/reserve/shrink_to_fit）、元素访问（[]/at/front/back/data）、全部修改器重载与返回值、非成员重载与 vector<bool> 特化，并附三指针内存模型、noexcept 扩容原理与迭代器失效速查表。
---

```cpp
#include <vector>

template <class T, class Alloc = std::allocator<T>>
class vector;
```

- **底层结构**：堆上连续动态数组（栈对象仅存 3 个指针，64 位下通常占 24 字节，详见 [手写动态顺序表](/blog/posts/ds-impl-01-dynamic-seqlist/)）。
- **核心复杂度**：随机访问 $O(1)$ · 尾部增删摊还 $O(1)$ · 中间/头部增删 $O(n)$。
- **迭代器类别**：随机访问迭代器（C++20 起为连续迭代器），支持 `++`、`--`、`+ n`、`- n`、`it2 - it1`、`<`。
- **一句话选型**：不确定用哪个容器时的默认第一选择；需要连续内存、缓存极致友好或对接 C API 时必选。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::vector`](https://cplusplus.com/reference/vector/vector/)，按功能分组列出全部常用成员与非成员函数，方便随时回查。

| 分类         | 函数 / 语法                    | 返回值                        | 复杂度          | 一句话说明                                              |
| :----------- | :----------------------------- | :---------------------------- | :-------------- | :------------------------------------------------------ |
| **构造赋值** | `vector(...)`                  | —                             | $O(1)$ / $O(n)$ | 默认 / 填充 / 区间 / 拷贝 / 移动 / 初始化列表 6 种构造  |
|              | `operator=`                    | `vector&`                     | $O(n)$ / $O(1)$ | 拷贝 / 移动 / 初始化列表赋值                            |
|              | `assign(...)`                  | `void`                        | $O(n)$          | 用新内容覆盖（填充 / 区间 / 列表），尽量复用已有容量    |
| **元素访问** | `v[i]`                         | `T&` / `const T&`             | $O(1)$          | 极速下标访问，**不检查越界**（越界为 UB）               |
|              | `v.at(i)`                      | `T&` / `const T&`             | $O(1)$          | 带越界检查，越界抛 `std::out_of_range`                  |
|              | `v.front()` / `v.back()`       | `T&` / `const T&`             | $O(1)$          | 首 / 尾元素引用（**空容器调用是 UB**）                  |
|              | `v.data()`                     | `T*` / `const T*`             | $O(1)$          | 底层连续数组首地址（C++11），空容器也可安全调用         |
| **迭代器**   | `begin()` / `end()`            | `iterator` / `const_iterator` | $O(1)$          | 正向首 / 尾后哨兵迭代器 `[begin, end)`                  |
|              | `cbegin()` / `cend()`          | `const_iterator`              | $O(1)$          | 强制只读正向迭代器（C++11）                             |
|              | `rbegin()` / `rend()`          | `reverse_iterator` 等         | $O(1)$          | 反向首 / 尾后迭代器，`++rit` 向前遍历                   |
|              | `crbegin()` / `crend()`        | `const_reverse_iterator`      | $O(1)$          | 强制只读反向迭代器（C++11）                             |
| **容量管理** | `empty()`                      | `bool`                        | $O(1)$          | 是否为空（统一习惯优先用 `empty()` 而非 `size() == 0`） |
|              | `size()`                       | `size_type`（无符号）         | $O(1)$          | 当前有效元素个数                                        |
|              | `max_size()`                   | `size_type`                   | $O(1)$          | 理论最大可容纳元素个数                                  |
|              | `capacity()`                   | `size_type`                   | $O(1)$          | 不触发扩容的前提下当前已分配总槽位数                    |
|              | `reserve(n)`                   | `void`                        | 最多 $O(n)$     | **只增 `capacity`、不改 `size`**，消除后续多次扩容      |
|              | `resize(n)` / `resize(n, val)` | `void`                        | 最多 $O(n)$     | **改变 `size`**：变大补构元素，变小析构尾部多余元素     |
|              | `shrink_to_fit()`              | `void`                        | 最多 $O(n)$     | 请求收缩 `capacity` 贴合 `size`（C++11，非强制）        |
| **修改器**   | `push_back(val)`               | `void`                        | 摊还 $O(1)$     | 尾插已有对象（左值拷贝，右值移动）                      |
|              | `emplace_back(args...)`        | `void` / C++17 **`T&`**       | 摊还 $O(1)$     | 用构造参数在尾部原地构造（C++11）                       |
|              | `pop_back()`                   | `void`                        | $O(1)$          | 析构并弹出尾元素（**空容器调用是 UB**，不返回值）       |
|              | `insert(pos, ...)`             | `iterator`（首个新元素）      | $O(n)$          | 在 `pos` 前插单个 / `n` 个 / 区间 / 列表                |
|              | `emplace(pos, args...)`        | `iterator`（新元素）          | $O(n)$          | 在 `pos` 前原地构造单个元素（C++11）                    |
|              | `erase(pos)` / `erase(f, l)`   | `iterator`（被删后继）        | $O(n)$          | 删单个或 `[f, l)` 区间，返回紧跟被删段后的有效迭代器    |
|              | `clear()`                      | `void`                        | $O(n)$          | 析构所有元素，`size` 归 0，**`capacity` 保持不变**      |
|              | `swap(other)`                  | `void`                        | **$O(1)$**      | 仅交换内部 3 根指针，零元素拷贝                         |
| **配置器**   | `get_allocator()`              | `allocator_type`              | $O(1)$          | 返回空间配置器副本                                      |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=`    | `bool`（C++20 `<=>`）         | $O(n)$          | 逐元素 / 字典序比较                                     |
|              | `std::swap(a, b)`              | `void`                        | $O(1)$          | 等价于 `a.swap(b)`                                      |
|              | `std::erase` / `std::erase_if` | `size_type`（删除数）         | $O(n)$          | **C++20** 一行按值 / 按条件批量删除                     |

---

## 二、构造、赋值与 `assign()` 详解

### 2.1 六种构造重载与 `()` vs `{}` 陷阱

| 重载形式                   | 写法示例                              | 结果与要点                                         |
| :------------------------- | :------------------------------------ | :------------------------------------------------- |
| 1. 默认构造（default）     | `std::vector<int> v;`                 | 空容器，`size() == 0`，通常不分配堆内存            |
| 2. 填充构造（fill）        | `std::vector<int> v(5);` / `v(5, 9);` | 5 个 `0` / 5 个 `9`                                |
| 3. 区间构造（range）       | `std::vector<int> v(first, last);`    | 拷贝 `[first, last)` 任意输入迭代器区间            |
| 4. 拷贝构造（copy）        | `std::vector<int> v2(v1);`            | 深拷贝全部元素                                     |
| 5. 移动构造（move，C++11） | `std::vector<int> v2(std::move(v1));` | $O(1)$ 窃取指针，`v1` 变空                         |
| 6. 列表构造（C++11）       | `std::vector<int> v{1, 2, 3};`        | 字面量列表；C++17 CTAD 可写 `std::vector v{1, 2};` |

> [!WARNING]
> **圆括号 `()` vs 花括号 `{}` 语义不同**：元素可由整数构造时，`{}` 优先匹配 `initializer_list`！
>
> - `std::vector<int>(5, 10)` → **5 个 10**：`[10, 10, 10, 10, 10]`；`std::vector<int>{5, 10}` → **2 个元素**：`[5, 10]`；
> - `std::vector<int>(5)` → **5 个 0**；`std::vector<int>{5}` → **1 个元素**：`[5]`。
> - 口诀：**给数量用 `()`，列举具体元素用 `{}`**。

### 2.2 `operator=` 与 `assign()` 全部重载

- `v = other;` / `v = std::move(other);` / `v = {1, 2, 3};`
- `v.assign(n, val);` —— 替换为 `n` 个 `val`；
- `v.assign(first, last);` —— 替换为 `[first, last)` 区间拷贝；
- `v.assign({1, 2, 3});` —— 替换为初始化列表。
- **优势**：循环中重置 `vector` 时，只要新长度 $\le$ 原 `capacity()`，`assign()` 直接复用已有堆内存，零重新分配。

```cpp title="构造、operator= 与 assign 常用写法速查"
#include <iostream>
#include <utility>
#include <vector>

int main() {
    std::vector<int> v1;                     // []
    std::vector<int> v2(4, 7);               // [7, 7, 7, 7]
    int arr[] = {10, 20, 30, 40};
    std::vector<int> v3(arr + 1, arr + 4);   // [20, 30, 40]
    std::vector<int> v4(v3);                 // 拷贝: [20, 30, 40]
    std::vector<int> v5(std::move(v4));      // 移动: v5=[20, 30, 40], v4 为空
    std::vector v6{1, 2, 3, 4};              // C++17 CTAD -> std::vector<int>

    // operator= 与 assign 覆盖内容
    v1 = {9, 8};                             // [9, 8]
    v1.assign(3, 5);                         // [5, 5, 5]
    v1.assign(v6.begin() + 1, v6.end());     // [2, 3, 4]
    v1.assign({100, 200});                   // [100, 200]

    std::cout << "v1=" << v1.size() << ", v2[0]=" << v2[0]
              << ", v5[0]=" << v5[0] << ", v6.size=" << v6.size() << '\n';
    return 0;
}
```

---

## 三、元素访问与迭代器函数详解

### 3.1 元素访问（`[]` / `at` / `front` / `back` / `data`）

- **`v[i]`**：无边界检查，性能等同原生数组；热点循环首选；
- **`v.at(i)`**：带越界检查，越界抛出 `std::out_of_range`；外部不可信索引首选；
- **`v.front()` / `v.back()`**：首尾元素引用，**空容器调用是未定义行为**（调用前务必判 `!v.empty()`）；
- **`v.data()`**：返回 `T*`（空容器时可能为 `nullptr`，**调用合法但不可解引用**）。对接 C API 时永远传 `v.data(), v.size()`，不要写 `&v[0]`（空容器时 `&v[0]` 直接 UB）。

### 3.2 8 个迭代器接口与遍历

- `begin()` / `end()`：正向半开区间 `[begin, end)`（参见 [左闭右开区间的优雅性](/blog/posts/why-python-range-is-half-open/)）；
- `cbegin()` / `cend()`：强制只读正向迭代器；
- `rbegin()` / `rend()`、`crbegin()` / `crend()`：反向迭代器，`++rit` 朝表头走。若需把反向迭代器传给 `erase()`，用 **`std::next(rit).base()`** 转换（`&*rit == &*(rit.base() - 1)`）。

```cpp title="元素访问、C API 互操作、8 迭代器与反向 erase 转换"
#include <algorithm>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <vector>

int sum_c_api(const int* p, std::size_t n) {
    int s = 0;
    for (std::size_t i = 0; i < n; ++i) s += p[i];
    return s;
}

int main() {
    std::vector<int> v{10, 20, 30, 40};
    v[1] = 25;
    std::cout << "front=" << v.front() << ", back=" << v.back()
              << ", sum=" << sum_c_api(v.data(), v.size()) << '\n';

    try {
        (void)v.at(99);
    } catch (const std::out_of_range& e) {
        std::cout << "at() caught: " << e.what() << '\n';
    }

    // 反向遍历 + 反向查找后转正向迭代器删除
    auto rit = std::find(v.rbegin(), v.rend(), 25);
    if (rit != v.rend()) {
        v.erase(std::next(rit).base()); // 删除 25 -> [10, 30, 40]
    }
    std::cout << "desc: ";
    for (auto it = v.crbegin(); it != v.crend(); ++it) std::cout << *it << ' ';
    std::cout << '\n';
    return 0;
}
```

---

## 四、容量管理函数详解（`size` / `capacity` / `reserve` / `resize` / `shrink_to_fit`）

### 4.1 `reserve(n)` vs `resize(n, val)` 核心对比

| 对比项                  | `v.reserve(n)`                      | `v.resize(n)` / `v.resize(n, val)`   |
| :---------------------- | :---------------------------------- | :----------------------------------- |
| **改变 `capacity()`？** | 若 `n > capacity()` 扩容到至少 `n`  | 若 `n > capacity()` 会先自动扩容     |
| **改变 `size()`？**     | ❌ **绝不改变**                     | ✅ **精确改为 `n`**                  |
| **构造 / 析构对象？**   | ❌ 只申请未初始化生内存             | ✅ 变大构造新元素，变小析构多余元素  |
| **调完能否写 `v[i]`？** | ❌ **不能！写 `i >= size()` 是 UB** | ✅ 可直接读写 `v[0]` 到 `v[n - 1]`   |
| **最佳场景**            | 已知大概数量 + 配合 `push_back`     | 开好定长缓冲区 / DP 数组直接下标写入 |

### 4.2 释放多余容量：`clear()` 不释放内存！

- `v.clear()` 只析构对象并令 `size() == 0`，**`capacity()` 丝毫不减**；
- 收缩容量到贴合 `size()`：调用 **`v.shrink_to_fit()`**（C++11 非强制请求，三大 STL 均实际收缩）；
- 100% 强制彻底释放堆内存：**`std::vector<int>().swap(v);`**。

```cpp title="reserve、resize、shrink_to_fit 与强制 swap 释放内存"
#include <iostream>
#include <vector>

int main() {
    std::vector<int> v;
    v.reserve(100); // size=0, capacity>=100（绝不可此时写 v[0]=1）
    for (int i = 0; i < 10; ++i) v.push_back(i);
    std::cout << "after push: size=" << v.size() << ", cap=" << v.capacity() << '\n';

    v.resize(15, -1); // 扩到 15 个元素，后 5 个填 -1
    v.resize(5);      // 截断到前 5 个元素，capacity 不变
    v.shrink_to_fit();
    std::cout << "after shrink: size=" << v.size() << ", cap=" << v.capacity() << '\n';

    v.clear();                      // size=0, cap 仍未释放
    std::vector<int>().swap(v);     // 彻底归零 capacity
    std::cout << "after swap-clear: size=" << v.size() << ", cap=" << v.capacity() << '\n';
    return 0;
}
```

---

## 五、修改器函数详解（增、删、换的全部重载与返回值）

### 5.1 尾插与尾删：`push_back`、`emplace_back`、`pop_back`

- **`push_back(const T&)` / `push_back(T&&)`**：拷贝或移动已有对象到尾部；
- **`emplace_back(Args&&... args)`**：通过完美转发（见 [万能引用与完美转发](/blog/posts/cpp-universal-references-and-perfect-forwarding/)）在尾部未初始化内存原地构造，省去临时对象；**C++17 起返回新元素引用 `T&`**（C++11/14 返回 `void`）；
  - 注意：`emplace_back` 属于直接初始化，可调用 `explicit` 构造函数（例如 `vector<vector<int>> m; m.emplace_back(100);` 会静默编过并插入 100 个 0，而 `push_back(100)` 会报错拦截）；
- **`pop_back()`**：弹出并析构尾部元素，返回 `void`（空容器调用为 UB）。

### 5.2 中间插入：`insert`（5 种重载）与 `emplace`

返回值规则：**全部返回指向「第一个新插入元素」的 `iterator`**（插入 0 个时返回 `pos` 对应迭代器）：

- `v.insert(pos, val)` / `v.insert(pos, std::move(val))` —— 插单个；
- `v.insert(pos, n, val)` —— 插 `n` 个 `val`；
- `v.insert(pos, first, last)` —— 插区间 `[first, last)`；
- `v.insert(pos, {1, 2, 3})` —— 插初始化列表；
- `v.emplace(pos, args...)` —— 在 `pos` 前原地构造单个元素。

### 5.3 删除元素：`erase`、批量删除与 $O(1)$ Swap-and-Pop

- **`v.erase(pos)`** —— 删单个，返回**被删元素之后第一个元素的新有效迭代器**（删尾元素则返回 `end()`）；
- **`v.erase(first, last)`** —— 删半开区间 `[first, last)`，返回新后继迭代器；
- **按值 / 按条件 $O(n)$ 批量删除**：
  - C++20 首选：**`std::erase(v, val)`** / **`std::erase_if(v, pred)`**（返回删除个数）；
  - C++11–17 写法：`v.erase(std::remove(v.begin(), v.end(), val), v.end())`；
- **不保序时 $O(1)$ 极速删除**：`v[idx] = std::move(v.back()); v.pop_back();`。

```cpp title="全部修改器重载、返回值与批量删除实测"
#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

struct User {
    std::string name;
    int age;
    User(std::string n, int a) : name(std::move(n)), age(a) {}
};

int main() {
    // 1. push_back vs emplace_back（C++17 返回引用）
    std::vector<User> users;
    users.reserve(4);
    users.push_back(User{"Alice", 24});
    auto& bob = users.emplace_back("Bob", 30);
    bob.age += 1;

    // 2. insert 各种重载（返回首个新元素迭代器）
    std::vector<int> v{10, 40};
    auto it = v.insert(v.begin() + 1, 20);        // [10, 20, 40], *it == 20
    v.insert(it + 1, 2, 30);                      // [10, 20, 30, 30, 40]
    v.insert(v.end(), {50, 60});                  // [10, 20, 30, 30, 40, 50, 60]

    // 3. erase 单删、区间删与循环安全删
    v.erase(v.begin());                           // 删 10 -> [20, 30, 30, 40, 50, 60]
    v.erase(v.begin() + 3, v.begin() + 5);        // 删 [40, 50) -> [20, 30, 30, 60]

    // 4. C++20 一行按值 / 按条件删除（返回删除个数）
#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    auto n1 = std::erase(v, 30);                  // [20, 60], n1 == 2
    auto n2 = std::erase_if(v, [](int x) { return x > 50; }); // [20], n2 == 1
    std::cout << "erased=" << (n1 + n2) << ", left=" << v[0] << '\n';
#endif

    // 5. O(1) swap 与字典序关系比较
    std::vector<int> other{1, 2, 3};
    std::cout << std::boolalpha << "(other < v): " << (other < v) << '\n';
    v.swap(other);
    std::cout << "after swap v.size=" << v.size() << ", users[1].age=" << users[1].age << '\n';
    return 0;
}
```

---

## 六、特化模板 `std::vector<bool>` 与成员类型速查

### 6.1 `std::vector<bool>` 的特殊行为与替代方案

[cplusplus.com — `std::vector<bool>`](https://cplusplus.com/reference/vector/vector-bool/) 是标准库按 **1 bit/元素** 压缩存储的历史特化：

- `operator[]` 返回代理类 `std::vector<bool>::reference` 而非 `bool&`：**没有 `data()`，不能取地址 `&vb[0]`，`bool& r = vb[0]` 编译失败，`auto x = vb[0]` 推导为代理对象（有悬空风险）**；
- 专属成员函数：`vb.flip()` / `vb[i].flip()`（翻转位）；
- 相邻 bit 共享同一字节，多线程并发写 `vb[0]` 和 `vb[1]` 存在数据竞争；
- **工程替代**：99% 场景改用 **`std::vector<uint8_t>`** / **`std::vector<char>`**；需要真正 `bool&` 用 `std::deque<bool>`；编译期定长位图用 `std::bitset<N>`。

### 6.2 12 个标准成员类型速查

`value_type`（`T`）、`allocator_type`（`Alloc`）、`reference`、`const_reference`、`pointer`、`const_pointer`、`iterator`、`const_iterator`、`reverse_iterator`、`const_reverse_iterator`、`difference_type`（`ptrdiff_t`）、`size_type`（无符号 `size_t`）。

---

## 七、底层内存模型、扩容机制与迭代器失效速查

### 7.1 三指针模型与 `noexcept` 移动扩容

```text
栈上 std::vector<int>（24B）        堆上连续内存块
+-----------------+                +----+----+----+----+----+----+
| _start          | -------------> | 10 | 20 | 30 | 40 |    |    |
| _finish         | ----------------------------------> ^         ^
| _end_of_storage | ----------------------------------------------+
+-----------------+
  size() = _finish - _start = 4    capacity() = _end_of_storage - _start = 6
```

- **几何扩容保证摊还 $O(1)$**：GCC / Clang 通常 **2 倍**扩容，MSVC 通常 **1.5 倍**扩容（证明见 [时间复杂度完全指南](/blog/posts/time-complexity-complete-guide/)）；
- **强异常安全与 `noexcept`**：只有自定义类型的移动构造标记了 **`noexcept`**，扩容搬家时才会移动而非静默退化为深拷贝！

```cpp title="实测：移动构造加不加 noexcept 对扩容行为的影响"
#include <iostream>
#include <vector>

struct NoNoexcept {
    NoNoexcept() = default;
    NoNoexcept(const NoNoexcept&) { std::cout << "NoNoexcept: Copy\n"; }
    NoNoexcept(NoNoexcept&&) { std::cout << "NoNoexcept: Move\n"; }
};

struct WithNoexcept {
    WithNoexcept() = default;
    WithNoexcept(const WithNoexcept&) { std::cout << "WithNoexcept: Copy\n"; }
    WithNoexcept(WithNoexcept&&) noexcept { std::cout << "WithNoexcept: Move\n"; }
};

int main() {
    std::vector<NoNoexcept> a;
    a.emplace_back();
    a.emplace_back(); // 触发扩容 -> 输出 Copy！

    std::vector<WithNoexcept> b;
    b.emplace_back();
    b.emplace_back(); // 触发扩容 -> 输出 Move！
    return 0;
}
```

### 7.2 迭代器、指针与引用失效规则表

| 操作                            | 触发扩容 / 重分配 | 未扩容                                         |
| :------------------------------ | :---------------- | :--------------------------------------------- |
| 只读操作（`[]`/`at`/`size` 等） | —                 | 均不失效                                       |
| `reserve` / `shrink_to_fit`     | **全部失效**      | 均不失效                                       |
| `push_back` / `emplace_back`    | **全部失效**      | 仅 `end()` 失效                                |
| `insert` / `emplace`            | **全部失效**      | **插入点及之后**（含 `end()`）失效；之前仍有效 |
| `erase`                         | —                 | **被删位置及之后**（含 `end()`）失效；之前有效 |
| `pop_back`                      | —                 | 仅被删尾元素与 `end()` 失效                    |
| `clear` / `assign` / `=`        | **全部失效**      | 全部失效                                       |
| `swap`                          | —                 | 元素迭代器/指针/引用**均不失效**（归属互换）   |

---

## 八、高频避坑与现代 C++ 演进速查

1. **无符号倒序下溢**：`for (size_t i = v.size() - 1; i >= 0; --i)` 会死循环或空容器下溢 → 改用反向迭代器 `crbegin()`/`crend()`，或 `for (size_t i = v.size(); i-- > 0; )` / C++20 `std::ssize(v)`；
2. **遍历中修改导致失效**：边遍历边 `push_back` 禁用范围 `for`；循环删除必须接住返回值 **`it = v.erase(it);`**；
3. **传参深拷贝**：只读传参用 **`const std::vector<T>&`** 或 C++20 **`std::span<const T>`**；返回局部 `vector` 直接 `return res;`（勿写 `return std::move(res)` 破坏 NRVO）；
4. **二维矩阵缓存友好**：高频数值计算优先用一维展平 `vector<int>(rows * cols)` 替代 `vector<vector<int>>`；
5. **现代 C++ 增量**：C++17 CTAD、`emplace_back` 返回 `T&`；C++20 `std::erase` / `std::erase_if`、`constexpr std::vector`、`<=>`、`std::ssize`；C++23 `append_range` / `insert_range` / `assign_range`。

### 参考资料

- [cplusplus.com — `std::vector` Class Template Reference](https://cplusplus.com/reference/vector/vector/)
- [cplusplus.com — `std::vector<bool>` Specialization Reference](https://cplusplus.com/reference/vector/vector-bool/)
