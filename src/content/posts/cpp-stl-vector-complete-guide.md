---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:45:00Z
title: "C++ STL std::vector 完全教程：内存模型、全量 API 速查、扩容机制、迭代器失效与实战避坑"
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
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，系统讲透 std::vector：从三指针连续内存布局、成员类型与 6 种构造方式切入，完整覆盖元素访问、8 个迭代器接口、size/capacity/resize/reserve/shrink_to_fit 容量体系、noexcept 移动扩容优化、push_back 与 emplace_back 对比、erase-remove 与 C++20 std::erase、迭代器失效全景表，以及 std::vector<bool> 特化陷阱与高频避坑清单。
---

在 C++ 标准模板库（STL）的所有容器里，**`std::vector`** 几乎永远是「拿不准选哪个容器时的默认第一选择」。

对照 [cplusplus.com 的 `std::vector` 参考文档](https://cplusplus.com/reference/vector/vector/)，它的核心定位非常精准：**一个能够自动管理存储、按需动态改变大小的连续序列容器（Sequence Container）**。

如果用一句话概括它的设计哲学，那就是 **「用极少量的额外预留内存，换取与原生数组完全一致的随机访问速度，以及自动化的动态扩容能力」**：

- **顺序容器（Sequence）**：元素严格按线性顺序排列，可通过位置直接访问；
- **连续动态数组（Dynamic array）**：元素在物理内存中连续存放，不仅支持 $O(1)$ 随机访问和普通指针算术偏移，还对 CPU 缓存预取（Cache Locality）极其友好；
- **配置器感知（Allocator-aware）**：底层通过 `Allocator` 对象统一管理内存分配与对象构造/析构，无需手动 `new[]` / `delete[]`。

如果你读过本博客数据结构专栏的 [手写动态顺序表（SeqList）](/blog/posts/ds-impl-01-dynamic-seqlist/)，`std::vector` 本质上就是那个 C 语言动态顺序表的 **泛型、异常安全、RAII 自动化完全体**。

先看一张横向选型表，明确 `std::vector` 在 C++ 序列容器中的位置：

| 对比维度         | 原生数组 `T[N]` / `std::array<T, N>` | **`std::vector<T>`**      | `std::deque<T>`        | `std::list<T>`         |
| :--------------- | :----------------------------------- | :------------------------ | :--------------------- | :--------------------- |
| **内存布局**     | 连续（栈上固定）                     | **堆上连续**              | 分段连续（中控数组）   | 双向链表（节点分散）   |
| **动态伸缩**     | ❌ 编译期固定大小                    | ✅ 运行期自动扩容         | ✅ 运行期自动扩容      | ✅ 随时按节点增删      |
| **随机访问**     | $O(1)$                               | **$O(1)$（最快）**        | $O(1)$（多一次寻址）   | $O(n)$（不支持下标）   |
| **尾部增删**     | ❌                                   | **摊还 $O(1)$**           | $O(1)$                 | $O(1)$                 |
| **头部增删**     | ❌                                   | $O(n)$（整体后移/前移）   | **$O(1)$**             | $O(1)$                 |
| **中间插入删除** | ❌                                   | $O(n)$（搬移后续元素）    | $O(n)$                 | 已知迭代器时 $O(1)$    |
| **CPU 缓存友好** | 极高                                 | **极高**                  | 高                     | 低（指针跳转）         |
| **迭代器稳定性** | 始终有效                             | 扩容全失效 / 增删后部失效 | 增删易失效（首尾特例） | **极稳（仅被删失效）** |

## Table of contents

---

## 一、类模板定义、底层内存布局与成员类型

### 1.1 类模板声明与模板参数

使用 `std::vector` 只需包含头文件 `<vector>`，其完整类模板声明为：

```cpp
#include <vector>

template <class T, class Alloc = std::allocator<T>>
class vector; // 通用模板
```

两个模板参数的含义非常直接：

1. **`T`（元素类型，别名 `value_type`）**：
   - 支持内置类型、结构体、类对象甚至嵌套容器；
   - **关键性能要求**（`cplusplus.com` 文档专门强调的一点）：**只有当 `T` 的移动构造函数保证了不抛异常（标记为 `noexcept`）时，标准库在扩容搬迁旧元素时才会放心地使用移动而非拷贝**。这一点我们会在第五节用实测代码验证。
2. **`Alloc`（空间配置器，别名 `allocator_type`）**：
   - 默认为 `std::allocator<T>`，负责向堆申请/归还原始内存（`allocate` / `deallocate`）并配合 `std::allocator_traits` 完成对象的原地构造与析构；
   - 可以通过成员函数 `v.get_allocator()` 获取当前容器持有的配置器副本（想深入了解 STL 为什么把内存分配和对象构造拆成两层，可延伸阅读 [SGI STL `stl_construct.h` 源码剖析](/blog/posts/sgi-stl-construct-and-destroy/) 与 [双层空间配置器 `stl_alloc.h`](/blog/posts/sgi-stl-two-level-allocator/)）。

### 1.2 三指针内存模型

主流 C++ 标准库（GCC `libstdc++`、Clang `libc++`、MSVC STL）中，`std::vector<T>` 对象本身放在栈上（或作为其他对象成员），内部只保存 **3 个指针**（64 位平台下 `sizeof(std::vector<T>)` 通常恒为 **24 字节**，与里面存了多少万个元素无关）：

```text
栈上 std::vector<int> 对象（24 字节）            堆上连续内存块
+------------------+                           +----+----+----+----+----+----+
| _start           | ------------------------> | 10 | 20 | 30 | 40 |    |    |
+------------------+                           +----+----+----+----+----+----+
| _finish          | ---------------------------------------------> ^         ^
+------------------+                                                |         |
| _end_of_storage  | ---------------------------------------------------------+
+------------------+

  size()     = _finish - _start           = 4（当前有效元素个数）
  capacity() = _end_of_storage - _start   = 6（当前已分配的总槽位数）
  剩余可直接尾插槽位 = capacity() - size() = 2（无需重新分配内存）
```

> [!NOTE]
> 在某些调试模式下（如 MSVC Debug 模式的 `_ITERATOR_DEBUG_LEVEL = 2`），标准库会额外存放一个代理指针用于迭代器越界和失效检查，此时 `sizeof(std::vector<T>)` 会比 Release 模式的 24 字节略大（例如 32 字节），这是正常现象。

### 1.3 成员类型（Member Types）速查

`std::vector` 定义了一整套标准嵌套类型别名，主要用于编写泛型模板代码（日常业务代码大多可以用 `auto` 代替）：

| 成员类型                 | 典型定义（默认配置器下）                | 说明                                                   |
| :----------------------- | :-------------------------------------- | :----------------------------------------------------- |
| `value_type`             | `T`                                     | 元素类型                                               |
| `allocator_type`         | `Alloc`                                 | 配置器类型（默认 `std::allocator<T>`）                 |
| `reference`              | `value_type&`                           | 元素左值引用                                           |
| `const_reference`        | `const value_type&`                     | 只读元素引用                                           |
| `pointer`                | `value_type*`                           | 元素指针（C++11 起由 `allocator_traits` 推导）         |
| `const_pointer`          | `const value_type*`                     | 只读元素指针                                           |
| `iterator`               | 随机访问迭代器                          | 可隐式转换为 `const_iterator`（C++20 起为连续迭代器）  |
| `const_iterator`         | 只读随机访问迭代器                      | 指向的元素不可修改                                     |
| `reverse_iterator`       | `std::reverse_iterator<iterator>`       | 反向迭代器                                             |
| `const_reverse_iterator` | `std::reverse_iterator<const_iterator>` | 只读反向迭代器                                         |
| `difference_type`        | 通常为 `std::ptrdiff_t`                 | 有符号整型，表示两个迭代器之差                         |
| `size_type`              | 通常为 `std::size_t`                    | **无符号整型**，用于 `size()`、`capacity()` 和下标类型 |

---

## 二、构造、析构与赋值

### 2.1 六种构造方式全解

根据文档，`std::vector` 提供 6 类常用构造函数，覆盖从空容器到区间拷贝、移动接管与列表初始化的所有场景：

```cpp title="std::vector 的 6 种构造方式"
#include <iostream>
#include <utility>
#include <vector>

void print_vec(const char* name, const std::vector<int>& v) {
    std::cout << name << " (size=" << v.size() << "): [";
    for (std::size_t i = 0; i < v.size(); ++i) {
        if (i > 0) std::cout << ", ";
        std::cout << v[i];
    }
    std::cout << "]\n";
}

int main() {
    // 1. 默认构造（default）：空容器，通常不分配任何堆内存
    std::vector<int> v1;

    // 2. 填充构造（fill）：指定数量与初值
    std::vector<int> v2(4);        // 4 个默认初始化的 0 -> [0, 0, 0, 0]
    std::vector<int> v3(4, 99);    // 4 个 99           -> [99, 99, 99, 99]

    // 3. 区间构造（range）：从任意一对输入迭代器 [first, last) 拷贝
    int raw[] = {10, 20, 30, 40, 50};
    std::vector<int> v4(raw + 1, raw + 4); // [20, 30, 40]

    // 4. 拷贝构造（copy）：深拷贝整段元素
    std::vector<int> v5(v4);

    // 5. 移动构造（move，C++11）：O(1) 窃取底层指针，v5 变为空（合法但未指定状态）
    std::vector<int> v6(std::move(v5));

    // 6. 初始化列表构造（initializer_list，C++11）：最直观的字面量写法
    std::vector<int> v7 = {1, 2, 3, 4, 5};
    std::vector<int> v8{6, 7, 8};

    // C++17 CTAD（类模板参数推导）：可省略 <int>
    std::vector v9{100, 200, 300};

    print_vec("v1", v1);
    print_vec("v2", v2);
    print_vec("v3", v3);
    print_vec("v4", v4);
    print_vec("v6", v6);
    print_vec("v7", v7);
    print_vec("v9", v9);
    return 0;
}
```

> [!WARNING]
> **新手第一大坑：圆括号 `()` vs 花括号 `{}` 的语义完全不同！**
> 当元素类型本身可以从整数构造（比如 `int`、`double`）时，花括号会**优先匹配 `std::initializer_list` 构造函数**：
>
> - `std::vector<int> a(5, 10);` → 创建 **5 个 10**：`[10, 10, 10, 10, 10]`
> - `std::vector<int> b{5, 10};` → 创建 **2 个元素**：`[5, 10]`
> - `std::vector<int> c(5);` → 创建 **5 个 0**：`[0, 0, 0, 0, 0]`
> - `std::vector<int> d{5};` → 创建 **1 个元素**：`[5]`
>
> 记忆口诀：**给具体元素列表用 `{}`，给数量 `n`（和填充值）一律用 `()`**。

### 2.2 析构、`operator=` 与 `assign()`

`std::vector` 离开作用域时，析构函数会自动按序析构每一个元素并释放整块堆内存，彻底杜绝内存泄漏。需要注意的是：**如果你存的是裸指针 `std::vector<Widget*>`，`vector` 析构时只会释放指针数组本身，不会帮你 `delete` 指向的对象**——此时应该改存 `std::vector<std::unique_ptr<Widget>>`。

重新覆盖已有 `vector` 的内容，可以使用 `operator=` 或 `assign()`：

```cpp title="operator= 与 assign 的常见用法"
std::vector<int> v{1, 2, 3, 4, 5};

// operator= 支持拷贝赋值、移动赋值、初始化列表赋值
v = {10, 20};                       // 变为 [10, 20]

// assign 支持「填充」「区间」「初始化列表」三种覆盖模式
v.assign(4, 7);                     // 变为 [7, 7, 7, 7]
std::vector<int> src{100, 200, 300, 400};
v.assign(src.begin() + 1, src.end()); // 变为 [200, 300, 400]
v.assign({8, 9});                   // 变为 [8, 9]
```

> [!TIP]
> 在循环中反复重置同一个 `vector` 时，用 `v.assign(...)`（或 `v.clear()` 后再写入）往往比每次重建局部 `std::vector` 更高效——只要新元素数量不超过当前 `capacity()`，它就能直接复用原有堆内存，做到 **零重新分配**。

---

## 三、元素访问：安全性、性能与 C 接口互操作

`std::vector` 提供了 5 个 $O(1)$ 元素访问成员函数：

| 成员函数    | 越界检查 | 空容器调用后果    | 返回值 / 典型场景                                         |
| :---------- | :------- | :---------------- | :-------------------------------------------------------- |
| `v[i]`      | ❌ 无    | 未定义行为 UB     | 极速下标访问，性能等同原生数组                            |
| `v.at(i)`   | ✅ 有    | 抛 `out_of_range` | 边界不确定的外部输入索引，安全第一                        |
| `v.front()` | ❌ 无    | 未定义行为 UB     | 首元素引用（等价于 `v[0]`），调用前务必确保 `!v.empty()`  |
| `v.back()`  | ❌ 无    | 未定义行为 UB     | 尾元素引用（等价于 `v[v.size() - 1]`），常配合 `pop_back` |
| `v.data()`  | —        | 安全（返回指针）  | 返回底层连续内存首地址 `T*`（C++11），无缝对接 C 接口     |

```cpp title="元素访问与 C 接口零拷贝交互"
#include <cstring>
#include <iostream>
#include <stdexcept>
#include <vector>

// 模拟一个只认裸指针 + 长度的传统 C API
int sum_c_api(const int* arr, std::size_t len) {
    int total = 0;
    for (std::size_t i = 0; i < len; ++i) total += arr[i];
    return total;
}

int main() {
    std::vector<int> v{10, 20, 30, 40};

    v[1] = 25;                            // 极速访问，不检查越界
    std::cout << "front=" << v.front()
              << ", back=" << v.back() << '\n';

    try {
        std::cout << v.at(10) << '\n';    // 越界：抛出 std::out_of_range
    } catch (const std::out_of_range& e) {
        std::cout << "caught: " << e.what() << '\n';
    }

    // ✅ 与 C API 交互的标准写法：始终使用 v.data() 与 v.size()
    std::cout << "sum = " << sum_c_api(v.data(), v.size()) << '\n';

    // ⚠️ 反例：如果 v 为空，&v[0] 是未定义行为（Debug 模式直接断言崩溃），而 v.data() 合法
    std::vector<int> empty_vec;
    int* p = empty_vec.data();            // ✅ 合法（可能为 nullptr，不可解引用）
    (void)p;
    return 0;
}
```

---

## 四、迭代器与遍历：8 个迭代器接口全解

`std::vector` 提供 **4 组共 8 个** 迭代器获取函数，统一采用左闭右开的半开区间 `[begin, end)` 约定（关于半开区间的数学优雅性，可看 [为什么区间要设计成左闭右开](/blog/posts/why-python-range-is-half-open/)）：

```text
          rend()               begin()                             end()
            |                     |                                  |
            v                     v                                  v
          [哨兵]    [  10  ]    [  20  ]    [  30  ]    [  40  ]   [哨兵]
                                                          ^
                                                          |
                                                      rbegin()

  正向遍历：begin()  --->  ++it  --->  end()    (输出: 10, 20, 30, 40)
  反向遍历：rbegin() --->  ++rit --->  rend()   (输出: 40, 30, 20, 10)
```

| 成员函数                | 返回类型                      | 引入版本 | 用途                                        |
| :---------------------- | :---------------------------- | :------- | :------------------------------------------ |
| `begin()` / `end()`     | `iterator` / `const_iterator` | C++98    | 正向首尾迭代器（对象为 `const` 时返回只读） |
| `cbegin()` / `cend()`   | `const_iterator`              | C++11    | **强制只读** 正向迭代器，防止误改元素       |
| `rbegin()` / `rend()`   | `reverse_iterator` 等         | C++98    | 反向首尾迭代器，`++rit` 朝数组开头移动      |
| `crbegin()` / `crend()` | `const_reverse_iterator`      | C++11    | **强制只读** 反向迭代器                     |

因为 `std::vector` 的迭代器是 **随机访问迭代器（Random Access Iterator）**，它支持所有类似原生指针的常数时间算术操作：`it + n`、`it - n`、`it2 - it1`、`it[n]`、`it1 < it2`。这使得 `std::vector` 可以无缝配合 `<algorithm>` 中几乎全部算法（包括要求随机访问的 `std::sort`、`std::nth_element` 和 `std::binary_search`）。

```cpp title="4 种常用遍历写法与算法配合"
#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::vector<std::string> words{"banana", "apple", "cherry"};

    // 1. 范围 for（只读推荐 const auto&，避免每个 string 发生深拷贝！）
    for (const auto& w : words) {
        std::cout << w << ' ';
    }
    std::cout << '\n';

    // 2. 范围 for 原地修改：使用 auto&
    for (auto& w : words) {
        w += "!";
    }

    // 3. 反向迭代器逆序遍历（比手写无符号下标倒序安全得多！）
    for (auto it = words.crbegin(); it != words.crend(); ++it) {
        std::cout << *it << ' ';
    }
    std::cout << '\n';

    // 4. 直接配合 STL 算法排序
    std::sort(words.begin(), words.end());

    // 反向迭代器转正向迭代器：若需传给 erase()，使用 rit.base()
    // 注意关系：&*rit == &*(rit.base() - 1)
    auto rit = std::find(words.rbegin(), words.rend(), "banana!");
    if (rit != words.rend()) {
        words.erase(std::next(rit).base()); // 删除找到的那个元素
    }
    return 0;
}
```

---

## 五、容量管理与动态扩容内幕（核心必懂）

容量管理是 `std::vector` 最能拉开新手与老手差距的地方，共有 7 个核心成员函数：

| 成员函数          | 时间复杂度  | 核心作用                                                                  |
| :---------------- | :---------- | :------------------------------------------------------------------------ |
| `size()`          | $O(1)$      | 返回当前有效元素个数                                                      |
| `capacity()`      | $O(1)$      | 返回不触发重新分配的前提下最多能容纳的元素个数                            |
| `max_size()`      | $O(1)$      | 返回系统/配置器理论上允许的最大元素个数（并非实际可用内存）               |
| `empty()`         | $O(1)$      | 判断是否为空（等价于 `size() == 0`，**统一习惯优先用 `empty()`**）        |
| `reserve(n)`      | 最多 $O(n)$ | **只增 `capacity`，不改 `size`**；若 `n <= capacity()` 什么都不做         |
| `resize(n, val)`  | 最多 $O(n)$ | **改变 `size`**：变大则补构新元素（默认或 `val`），变小则析构多余尾部元素 |
| `shrink_to_fit()` | 最多 $O(n)$ | 请求将 `capacity` 收缩到与 `size` 匹配（C++11，非强制性请求）             |

### 5.1 几何倍增扩容与摊还 $O(1)$

当 `size() == capacity()` 时继续 `push_back`，`std::vector` 必须经历三步「搬家」：

1. 向堆申请一块**更大的新连续内存**；
2. 将旧内存里的所有元素**移动**（或拷贝）到新内存中；
3. 析构旧内存里的对象，并释放旧内存块。

如果每次扩容只多申请 `+1` 或 `+10` 格，连续插入 $n$ 个元素将触发 $\Theta(n)$ 次整体搬家，总代价退化为 $O(n^2)$。因此 C++ 标准硬性要求：**扩容必须按几何级数（对数频率）增长**，以保证 `push_back` 的**摊还时间复杂度为 $O(1)$**（具体势能法证明可参考 [《时间复杂度完全指南》](/blog/posts/time-complexity-complete-guide/)）：

- **GCC `libstdc++` / Clang `libc++`**：通常采用 **2 倍扩容**（`1 → 2 → 4 → 8 → 16 ...`）；
- **MSVC STL**：通常采用 **1.5 倍扩容**（`new_cap = old_cap + old_cap / 2`，`1 → 2 → 3 → 4 → 6 → 9 → 13 → 19 ...`），更有利于复用之前释放的旧堆块，减少内存碎片。

运行下面这段小程序，立刻能看到你本机编译器的真实扩容序列：

```cpp title="观测本机 STL 的扩容轨迹"
#include <iostream>
#include <vector>

int main() {
    std::vector<int> v;
    std::size_t prev_cap = v.capacity();
    std::cout << "initial: size=" << v.size() << ", cap=" << prev_cap << '\n';

    for (int i = 1; i <= 20; ++i) {
        v.push_back(i);
        if (v.capacity() != prev_cap) {
            prev_cap = v.capacity();
            std::cout << "after push " << i
                      << ": size=" << v.size()
                      << ", new cap=" << prev_cap << '\n';
        }
    }
    return 0;
}
```

### 5.2 `reserve()` vs `resize()`：彻底分清这对双胞胎

这是面试和工程中最容易混淆的两个接口：

| 对比项                  | `v.reserve(n)`                              | `v.resize(n)` / `v.resize(n, val)`              |
| :---------------------- | :------------------------------------------ | :---------------------------------------------- |
| **改变 `capacity()`？** | 当 `n > capacity()` 时增大到至少 `n`        | 若 `n > capacity()` 会先自动扩容                |
| **改变 `size()`？**     | ❌ **绝不改变**                             | ✅ **将 `size()` 精确设为 `n`**                 |
| **构造 / 析构元素？**   | ❌ 只申请未初始化的原始生内存               | ✅ 变大构造新元素，变小析构多余元素             |
| **调完后能用 `v[i]`？** | ❌ **不能！访问 `i >= size()` 是 UB！**     | ✅ 可以直接读写 `v[0]` ~ `v[n - 1]`             |
| **典型场景**            | 已知大概数量，配合 `push_back` 避免多次扩容 | 预先开好 `n` 个有效槽位（如 DP 表、接收缓冲区） |

```cpp title="reserve 与 resize 的正确对比"
// 场景 A：已知要塞 1000 个元素 -> reserve + push_back / emplace_back
std::vector<int> a;
a.reserve(1000);          // size=0, capacity>=1000（0 次默认构造，后续插入 0 次扩容）
for (int i = 0; i < 1000; ++i) {
    a.push_back(i);
}
// ⚠️ 错误示范：a.reserve(1000); a[0] = 42;  <-- 未定义行为！此时 size 还是 0！

// 场景 B：当定长缓冲区或 DP 数组直接下标写入 -> resize
std::vector<int> dp;
dp.resize(100, -1);       // size=100, capacity>=100，全部初始化为 -1
dp[0] = 0;                // ✅ 完全合法
dp.resize(10);            // 截断到前 10 个元素，后 90 个被析构，但 capacity 保持不变
```

### 5.3 `clear()`、`shrink_to_fit()` 与真正释放堆内存

一个极易踩中的认知误区：**`v.clear()` 只会析构所有元素、把 `size()` 归零，但完全不会释放底层堆内存（`capacity()` 保持原样）！**

如果你用 `vector` 临时缓存了 100 MB 数据，用完后想把内存真正还给系统：

```cpp title="释放多余 capacity 的两种方式"
std::vector<int> big(1'000'000, 42);
big.clear();
// 此时 big.size() == 0，但 big.capacity() 依然 >= 1,000,000！

// 方式 1（C++11 推荐）：shrink_to_fit()
// 标准规定它是「非强制性请求（non-binding request）」，但主流三大 STL 均会实际收缩
big.shrink_to_fit();

// 方式 2（经典 swap 惯用法，C++98 通用，100% 强制归零容量）：
std::vector<int>().swap(big);
// 若希望保留现有有效元素仅裁掉多余容量：std::vector<int>(big).swap(big);
```

### 5.4 深入底层：为什么移动构造函数必须写 `noexcept`？

还记得开头从 `cplusplus.com` 摘出的那句提醒吗？

> _Only if `T` is guaranteed to not throw while moving, implementations can optimize to move elements instead of copying them during reallocations._

原因在于 **`std::vector::push_back` 必须提供强异常安全保证（Strong Exception Guarantee）**：如果扩容搬家搬到一半突然抛出异常，旧 `vector` 必须完好无损地回滚到调用前的状态。

- 如果用 **拷贝构造** 搬家：拷贝到一半抛异常，直接销毁新内存里已拷贝的那一半，旧内存里的数据丝毫未动，完美满足强异常安全；
- 如果用 **可能抛异常的移动构造** 搬家：移动到一半抛异常，前半段旧元素已经被「掏空」了，再也回滚不回去！

因此标准库在底层使用 `std::move_if_noexcept`：只有当 `T` 的移动构造函数标记了 **`noexcept`**（或没有可用的拷贝构造函数），扩容时才会执行移动，否则**静默退化为昂贵的拷贝构造**！

```cpp title="实测：不写 noexcept 导致 vector 扩容退化为拷贝"
#include <iostream>
#include <vector>

struct BadItem {
    BadItem() = default;
    BadItem(const BadItem&) { std::cout << "BadItem:  Copy\n"; }
    BadItem(BadItem&&) { std::cout << "BadItem:  Move\n"; } // ❌ 没加 noexcept！
};

struct GoodItem {
    GoodItem() = default;
    GoodItem(const GoodItem&) { std::cout << "GoodItem: Copy\n"; }
    GoodItem(GoodItem&&) noexcept { std::cout << "GoodItem: Move\n"; } // ✅ 加了 noexcept
};

int main() {
    std::cout << "--- BadItem (no noexcept) ---\n";
    std::vector<BadItem> bad;
    bad.emplace_back();
    bad.emplace_back(); // 触发扩容：被迫调用 Copy！

    std::cout << "--- GoodItem (with noexcept) ---\n";
    std::vector<GoodItem> good;
    good.emplace_back();
    good.emplace_back(); // 触发扩容：放心调用 Move！
    return 0;
}
```

实际运行输出：

```text
--- BadItem (no noexcept) ---
BadItem:  Copy
--- GoodItem (with noexcept) ---
GoodItem: Move
```

> [!IMPORTANT]
> 凡是打算放进 `std::vector` 的自定义类，只要手写了移动构造函数和移动赋值运算符，**务必加上 `noexcept`**（或者遵循 Rule of Zero 直接不手写，让编译器自动生成带 `noexcept` 的默认移动操作）。

---

## 六、修改器：增、删、改、换与非成员运算符

先把 `std::vector` 的全部修改器汇总成一张速查表：

| 成员函数                            | 时间复杂度  | 说明                                                                |
| :---------------------------------- | :---------- | :------------------------------------------------------------------ |
| `push_back(x)`                      | 摊还 $O(1)$ | 尾插已有对象（左值拷贝，右值移动）                                  |
| `emplace_back(args...)`             | 摊还 $O(1)$ | C++11：直接用构造参数在尾部内存原地构造（C++17 返回引用）           |
| `pop_back()`                        | $O(1)$      | 析构并弹出尾部元素（**空容器调用是 UB**，且不返回被删值）           |
| `insert(pos, ...)`                  | $O(n)$      | 在 `pos` 前插入单个/多个/区间/列表元素，返回指向首个新元素的迭代器  |
| `emplace(pos, args...)`             | $O(n)$      | C++11：在 `pos` 前原地构造单个元素，返回指向新元素的迭代器          |
| `erase(pos)` / `erase(first, last)` | $O(n)$      | 删除单个或 `[first, last)` 区间，返回被删区段后第一个元素的新迭代器 |
| `clear()`                           | $O(n)$      | 析构所有元素，`size` 变 0，`capacity` 不变                          |
| `swap(other)`                       | **$O(1)$**  | 仅交换内部 3 个指针，不拷贝/移动任何元素                            |
| `assign(...)`                       | $O(n)$      | 替换为新的填充/区间/列表内容                                        |

### 6.1 `push_back` vs `emplace_back`：到底有什么区别？

`emplace_back` 通过模板参数包与 **完美转发（Perfect Forwarding）**（原理详解见本专栏第 1 篇 [万能引用与完美转发](/blog/posts/cpp-universal-references-and-perfect-forwarding/)），直接把构造函数参数原封不动地交给 `placement new`，在 `vector` 尾部未初始化内存上**原地构造对象**，省去了一次临时对象的创建与移动/拷贝：

```cpp title="push_back 与 emplace_back 对比"
#include <iostream>
#include <string>
#include <vector>

struct User {
    std::string name;
    int age;
    User(std::string n, int a) : name(std::move(n)), age(a) {}
};

int main() {
    std::vector<User> users;
    users.reserve(4);

    // 1. 传构造参数：emplace_back 原地构造，少一次临时对象 + 移动构造
    users.push_back(User("Alice", 24));   // 构造临时 User -> 移动到 vector -> 析构临时对象
    users.emplace_back("Bob", 30);        // ✅ 直接在尾部槽位调用 User("Bob", 30)

    // 2. C++17 起，emplace_back 返回新元素的引用（C++11/14 返回 void）
    auto& ref = users.emplace_back("Charlie", 28);
    ref.age += 1;

    // 3. 已有现成对象时，两者完全等价（传左值都拷贝，std::move 都移动）
    User dave("Dave", 35);
    users.push_back(std::move(dave));
    return 0;
}
```

> [!CAUTION]
> **`emplace_back` 的一个小陷阱**：它属于直接初始化（Direct-initialization），**能够隐式调用 `explicit` 构造函数**！
> 例如 `std::vector<std::vector<int>> matrix;`：
>
> - `matrix.push_back(100);` → ❌ 编译报错（`vector(size_t)` 是 `explicit` 的，帮你拦住了笔误）；
> - `matrix.emplace_back(100);` → ✅ 静默通过！它会直接构造一个包含 100 个 0 的内层 `vector`。
>
> 所以当你想压入一个现成对象、希望编译器帮你严格检查类型转换时，`push_back` 反而更安全。

### 6.2 删除元素的 3 种标准姿势

#### 姿势 1：按位置删单个或一段区间（`erase`）

```cpp
std::vector<int> v{10, 20, 30, 40, 50};
v.erase(v.begin() + 1);                 // 删除 20 -> [10, 30, 40, 50]
v.erase(v.begin() + 1, v.begin() + 3);  // 删除 [30, 40) -> [10, 50]
```

#### 姿势 2：按值 / 按条件批量删除（`erase-remove` vs C++20 `std::erase`）

千万不要对需要大量删除的场景反复在循环里调 `v.erase(pos)`（每次都搬移后续元素，总复杂度退化为 $O(n^2)$）！标准解法总复杂度严格为 **$O(n)$**：

```cpp title="按值/按条件 O(n) 批量删除"
#include <algorithm>
#include <vector>

int main() {
    std::vector<int> v{1, 2, 3, 2, 4, 5, 2, 6};

    // ✅ C++11/14/17 标准写法：erase-remove 惯用法
    // 注意：std::remove 不会改变容器 size，只是把保留的元素前移并返回新的逻辑尾迭代器
    v.erase(std::remove(v.begin(), v.end(), 2), v.end()); // [1, 3, 4, 5, 6]

    // 按条件删除所有奇数
    v.erase(std::remove_if(v.begin(), v.end(),
                           [](int x) { return x % 2 != 0; }),
            v.end());                                     // [4, 6]

#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    // ✅ C++20 终极简化：标准库直接提供非成员函数 std::erase / std::erase_if（返回删除个数）
    std::vector<int> v2{1, 2, 3, 2, 4, 5};
    std::erase(v2, 2);                                    // [1, 3, 4, 5]
    std::erase_if(v2, [](int x) { return x > 3; });       // [1, 3]
#endif
    return 0;
}
```

#### 姿势 3：不要求保持顺序时的 $O(1)$ 极速删除（Swap-and-Pop）

游戏开发（如 ECS 实体池、子弹数组）中如果元素顺序无所谓，删除索引 `idx` 只需和最后一个元素交换再 `pop_back`，完全避免 $O(n)$ 搬移：

```cpp
// 将待删元素与尾元素交换（或直接移动覆盖），再弹出尾部 -> O(1)
if (idx < v.size()) {
    v[idx] = std::move(v.back());
    v.pop_back();
}
```

### 6.3 `swap` 与非成员运算符重载

`cplusplus.com` 文档底部列出了两类非常实用的非成员函数重载：

1. **`std::swap(v1, v2)`**（与成员函数 `v1.swap(v2)` 等价）：
   只交换两个 `vector` 的内部指针，时间复杂度严格 **$O(1)$**，绝不拷贝或移动元素（前提是配置器相等/可传播）。甚至连指向原元素的迭代器、指针和引用都不会失效，只是归属权互换了（`end()` 迭代器除外）。
2. **关系运算符（`==`, `!=`, `<`, `<=`, `>`, `>=` 以及 C++20 的 `<=>`）**：
   - `==`：先比 `size()`，再逐元素比较；
   - `<` / `>` 等：按 **字典序**（Lexicographical order）逐元素比较（就像查英文词典：`{1, 2, 10} < {1, 3}` 为 `true`）。

---

## 七、迭代器、指针与引用失效规则全景表

因为 `std::vector` 底层是连续内存，一旦发生扩容搬家或中间增删，指向旧地址的迭代器、指针和引用极易变成 **悬空状态（Dangling）**，继续解引用就是经典的未定义行为（轻则读到垃圾值，重则直接段错误崩溃）。

把下面这张表刻进肌肉记忆：

| 操作                                  | 是否触发扩容 | 失效范围（迭代器、指针、引用）                               |
| :------------------------------------ | :----------- | :----------------------------------------------------------- |
| 所有只读操作（`at`、`[]`、`size` 等） | 否           | **均不失效**                                                 |
| `reserve` / `shrink_to_fit`           | 发生重分配   | **全部失效**（未重分配则均不失效）                           |
| `push_back` / `emplace_back`          | 触发扩容     | **全部失效**                                                 |
| `push_back` / `emplace_back`          | 未扩容       | **仅 `end()` 失效**，其余元素迭代器/指针/引用依然有效        |
| `insert` / `emplace`                  | 触发扩容     | **全部失效**                                                 |
| `insert` / `emplace`                  | 未扩容       | **插入点及之后**（含 `end()`）全部失效；插入点之前仍有效     |
| `erase`                               | 否           | **被删位置及之后**（含 `end()`）全部失效；被删位置之前仍有效 |
| `pop_back`                            | 否           | **仅被删的最后一个元素与 `end()` 失效**，其余仍有效          |
| `clear` / `assign` / `operator=`      | 可能         | **全部失效**                                                 |
| `resize`                              | 触发扩容     | **全部失效**；未扩容缩小时仅被裁掉元素与 `end()` 失效        |
| `swap`                                | 否           | **元素迭代器/指针/引用均不失效**（仅 `end()` 失效）          |

### 三个最经典的失效翻车现场与正确写法

```cpp title="三大迭代器/引用失效坑与修复方案"
#include <iostream>
#include <vector>

int main() {
    // ❌ 坑 1：边遍历边 push_back（范围 for 底层缓存了 begin/end，一旦扩容立即野指针！）
    std::vector<int> v1{1, 2, 3};
    // for (int x : v1) { v1.push_back(x * 10); } // 💥 致命 UB！
    // ✅ 修复：先记录原始长度，按索引循环（或提前 reserve 足够空间）
    const std::size_t orig_n = v1.size();
    v1.reserve(orig_n * 2);
    for (std::size_t i = 0; i < orig_n; ++i) {
        v1.push_back(v1[i] * 10);
    }

    // ❌ 坑 2：循环中 erase 后继续 ++it（it 已失效，既可能跳过紧邻元素，又可能直接崩溃）
    std::vector<int> v2{1, 2, 2, 3, 4};
    // for (auto it = v2.begin(); it != v2.end(); ++it) {
    //     if (*it == 2) v2.erase(it); // 💥 it 失效后循环头再 ++it 是 UB！
    // }
    // ✅ 修复：用 erase() 返回的新有效迭代器接管（更推荐直接用 erase-remove 或 C++20 std::erase）
    for (auto it = v2.begin(); it != v2.end(); ) {
        if (*it == 2) {
            it = v2.erase(it);
        } else {
            ++it;
        }
    }

    // ❌ 坑 3：持有元素引用/指针后继续尾插导致扩容悬空
    std::vector<int> v3{100};
    int& first = v3[0];
    v3.push_back(200); // 可能触发扩容搬家 -> first 此时已是悬空引用！
    // std::cout << first; // 💥 UB！
    (void)first;
    // ✅ 修复：用索引 0 代替长期持有的引用，或提前 reserve 彻底杜绝扩容
    return 0;
}
```

---

## 八、臭名昭著的特化：`std::vector<bool>` 为什么与众不同？

在 `cplusplus.com` 文档最下方的 **Template specializations** 栏目里，单独列出了 **`std::vector<bool>`**。这是 C++98 时期一次著名的「好心办坏事」的历史遗留设计：

为了省内存，标准库对 `T = bool` 做了全特化，**把每个 `bool` 压缩成 1 个 bit 存储**（理论上节省 8 倍空间）。但 C++ 最小可寻址单位是字节（byte），**不存在指向单个 bit 的引用 `bool&` 或指针 `bool*`**！

因此 `std::vector<bool>` 不得不引入一个内部代理类 `std::vector<bool>::reference` 来模拟 `bool&`，从而引发一连串反直觉的怪异行为：

```cpp title="std::vector<bool> 的经典陷阱演示"
#include <iostream>
#include <vector>

int main() {
    std::vector<bool> flags{true, false, true};

    // 1. ❌ 编译失败：无法取单个 bit 的地址，也没有 data() 成员函数！
    // bool* p = &flags[0];
    // bool* d = flags.data();

    // 2. ❌ 编译失败：代理对象是右值，无法绑定到非 const 的 bool&！
    // bool& ref = flags[0];

    // 3. ⚠️ 隐蔽陷阱：auto 推导出来的不是 bool，而是 std::vector<bool>::reference 代理对象！
    auto proxy = flags[0];
    proxy = false; // 这竟然改掉了 flags[0]！（而如果 flags 先销毁或扩容，proxy 就悬空了！）

    // ✅ 正确取布尔值：显式写 bool
    bool val = flags[0];
    std::cout << "flags[0] = " << std::boolalpha << val << '\n';

    // 4. 专属成员函数 flip()：一键翻转所有位（或单个代理位）
    flags.flip();
    flags[1].flip();
    return 0;
}
```

除此之外，因为相邻的 8 个 `bool` 挤在同一个字节里，**多线程并发修改 `flags[0]` 和 `flags[1]` 会产生数据竞争（Data Race）**（而普通 `std::vector<T>` 并发修改不同索引元素是线程安全的）！

**工程实践中的 3 种替代方案**：

| 需求场景                       | 推荐替代品                                   | 优势                                                    |
| :----------------------------- | :------------------------------------------- | :------------------------------------------------------ |
| 日常布尔数组（99% 场景首选）   | `std::vector<uint8_t>` / `std::vector<char>` | 真正满足标准容器规范，支持 `data()`、无代理坑、读写极快 |
| 确实需要标准 `bool&` 语义      | `std::deque<bool>`                           | 没有 bit 压缩特化，元素就是真正的 `bool`                |
| 编译期长度已知，追求极致省内存 | `std::bitset<N>`                             | 栈上定长位图，支持 `&` / `\|` / `^` / `count()` 位运算  |

---

## 九、实战高频避坑清单与现代 C++ 演进速查

### 9.1 实战中最容易踩的 4 个高频坑

#### 坑 1：对 `v.size() - 1` 做无符号倒序循环导致下溢死循环

`v.size()` 返回的是**无符号整数 `size_t`**！当 `v` 为空时，`v.size() - 1` 不是 `-1`，而是 `18446744073709551615`（$2^{64} - 1$）！哪怕 `v` 非空，写 `for (size_t i = v.size() - 1; i >= 0; --i)` 也会在 `i == 0` 再 `--i` 时回绕成最大值，直接死循环越界崩溃。

```cpp
// ❌ 致命错误：无符号数永远 >= 0，且空 vector 时 v.size() - 1 立刻下溢！
// for (std::size_t i = v.size() - 1; i >= 0; --i) { ... }

// ✅ 修复 1（首选）：直接用反向迭代器
for (auto it = v.crbegin(); it != v.crend(); ++it) { /* ... */ }

// ✅ 修复 2（需要下标时）：先递减再使用，或 C++20 使用 std::ssize(v)
for (std::size_t i = v.size(); i-- > 0; ) {
    // 安全访问 v[i]，空容器不会进入循环，i == 0 结束后干净退出
}
```

#### 坑 2：函数按值传 `std::vector` 导致静默深拷贝

```cpp
// ❌ 每次调用都把整块堆内存深拷贝一份
int sum_bad(std::vector<int> v);

// ✅ 只读传参：使用 const 引用（C++20 更推荐轻量级视图 std::span<const int>）
int sum_good(const std::vector<int>& v);

// ✅ 函数内部需要构造并返回 vector：直接按值返回（NRVO / 移动语义，零拷贝开销）
std::vector<int> make_data() {
    std::vector<int> res;
    res.reserve(100);
    // ...
    return res; // 不要多此一举写 return std::move(res)，反而可能破坏 NRVO！
}
```

#### 坑 3：把 `vector<vector<T>>` 当高频二维矩阵，白白损失缓存局部性

`std::vector<std::vector<int>> grid(rows, std::vector<int>(cols))` 的每一行都是**独立分配的堆块**，内存彼此不连续，需要两次指针解引用（`grid[r]` 再 `[c]`），在图像处理、科学计算或密集 DP 中缓存命中率远不如**一维展平存储**：

```cpp
// 内存完全连续，只需 1 次堆分配，缓存命中率拉满
std::vector<int> flat(rows * cols, 0);
auto at = [&](std::size_t r, std::size_t c) -> int& {
    return flat[r * cols + c];
};
```

#### 坑 4：忘记预分配 `reserve()` 或用 `v[i]` 越界写入未初始化容量

- 已知最终规模大概为 `N` 且通过 `push_back` / `emplace_back` 逐个塞入 → **循环前先 `v.reserve(N)`**，把多次扩容搬家降为 1 次分配；
- 切忌 `v.reserve(N)` 后直接写 `v[i] = val`——`reserve` 没改 `size()`，必须配合 `push_back` / `emplace_back`，若想直接用下标赋值请改用 `resize(N)`。

---

### 9.2 现代 C++（C++17 ~ C++23）对 `std::vector` 的重要补充

需要注意的是，[cplusplus.com](https://cplusplus.com/reference/vector/vector/) 的内容主要停留在 **C++11 / C++14**。在现代 C++ 工程中，还有几项非常实用的新增特性值得顺手掌握：

| 标准版本  | 新增特性                                         | 实用价值                                                      |
| :-------- | :----------------------------------------------- | :------------------------------------------------------------ |
| **C++17** | 类模板参数推导（CTAD）                           | 可直接写 `std::vector v{1, 2, 3};` 省略模板参数               |
| **C++17** | `emplace_back()` 返回 `reference`                | 省去 `v.emplace_back(...); auto& x = v.back();` 的冗余写法    |
| **C++20** | `std::erase` / `std::erase_if`                   | 一行替代冗长的 `erase-remove` 惯用法，并返回被删除的元素个数  |
| **C++20** | `constexpr std::vector`                          | 支持在编译期 `constexpr` 函数内临时使用 `std::vector`         |
| **C++20** | 三路比较 `<=>` 与 `std::ssize(v)`                | 统一比较语义；`std::ssize` 返回有符号长度，消除无符号减法隐患 |
| **C++23** | `append_range` / `insert_range` / `assign_range` | 直接把整个 Ranges 视图批量追加/插入，告别手写 `begin`/`end`   |

---

### 参考资料

- [cplusplus.com — `std::vector` Class Template Reference](https://cplusplus.com/reference/vector/vector/)
- [cplusplus.com — `std::vector<bool>` Specialization Reference](https://cplusplus.com/reference/vector/vector-bool/)
