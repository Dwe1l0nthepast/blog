---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:57:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::deque 速查与实战手册：全量成员函数、双端操作、分段内存模型与失效规则"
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
  order: 3
description: 面向日常查阅与实战的 std::deque 完整中文函数手册：开篇提供全量成员函数一图速查表，逐类详解构造与赋值、元素访问（为何无 data()）、8 个随机访问迭代器、容量接口（为何无 capacity/reserve）、双端与中间 12 个修改器重载及返回值，并附中控数组分段内存模型、首尾插入“迭代器失效但指针引用绝不失效”全景表与单调队列实战。
---

```cpp
#include <deque>

template <class T, class Alloc = std::allocator<T>>
class deque; // Double-ended queue，常读作 "deck"
```

- **底层结构**：中控指针数组（Map）+ 多块定长连续缓冲区（Chunk）组成的分段连续数组。
- **核心复杂度**：随机访问 $O(1)$ · **头部与尾部增删均摊还 $O(1)$** · 中间增删 $O(n)$。
- **迭代器类别**：随机访问迭代器（**非连续迭代器**），支持 `++`/`--`/`+ n`/`std::sort`，但**不支持指针跨块偏移**。
- **一句话选型**：需要双端 $O(1)$ 增删 + 随机访问，或需要「首尾追加时已有元素地址永不变（可存 `std::mutex`）」时选用；同时是 `std::queue` / `std::stack` 默认底层。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::deque`](https://cplusplus.com/reference/deque/deque/)，按功能分组列出全部常用成员与非成员函数。

| 分类         | 函数 / 语法                                    | 返回值                        | 复杂度               | 一句话说明                                              |
| :----------- | :--------------------------------------------- | :---------------------------- | :------------------- | :------------------------------------------------------ |
| **构造赋值** | `deque(...)`                                   | —                             | $O(1)$ / $O(n)$      | 默认 / 填充 / 区间 / 拷贝 / 移动 / 初始化列表 6 种构造  |
|              | `operator=` / `assign(...)`                    | `deque&` / `void`             | $O(n)$               | 赋值或按填充 / 区间 / 列表覆写                          |
| **元素访问** | `d[i]`                                         | `T&` / `const T&`             | $O(1)$               | 随机访问（两次寻址），不检查越界                        |
|              | `d.at(i)`                                      | `T&` / `const T&`             | $O(1)$               | 带越界检查，越界抛 `std::out_of_range`                  |
|              | `d.front()` / `d.back()`                       | `T&` / `const T&`             | $O(1)$               | 首 / 尾元素引用（**空容器调用为 UB**；**无 `data()`**） |
| **迭代器**   | `begin()` / `end()`、`cbegin()` / `cend()`     | `iterator` / `const_iterator` | $O(1)$               | 正向随机访问迭代器（支持 `std::sort`）                  |
|              | `rbegin()` / `rend()`、`crbegin()` / `crend()` | `reverse_iterator` 等         | $O(1)$               | 反向迭代器                                              |
| **容量管理** | `empty()` / `size()` / `max_size()`            | `bool` / `size_type`          | $O(1)$               | 基础容量查询（**无 `capacity()` 和 `reserve()`**）      |
|              | `resize(n)` / `resize(n, val)`                 | `void`                        | $O(\|n-\text{sz}\|)$ | 改变有效元素个数                                        |
|              | `shrink_to_fit()`                              | `void`                        | 最多 $O(n)$          | 请求释放多余空闲 Chunk（C++11，非强制）                 |
| **头部修改** | `push_front(val)`                              | `void`                        | **摊还 $O(1)$**      | 队头插入已有对象（左值拷贝，右值移动）                  |
|              | `emplace_front(args...)`                       | `void` / C++17 **`T&`**       | **摊还 $O(1)$**      | 队头原地构造（C++11）                                   |
|              | `pop_front()`                                  | `void`                        | **$O(1)$**           | 弹出并析构队头（空容器调用为 UB，不返回值）             |
| **尾部修改** | `push_back(val)`                               | `void`                        | **摊还 $O(1)$**      | 队尾插入已有对象                                        |
|              | `emplace_back(args...)`                        | `void` / C++17 **`T&`**       | **摊还 $O(1)$**      | 队尾原地构造（C++11）                                   |
|              | `pop_back()`                                   | `void`                        | **$O(1)$**           | 弹出并析构队尾（空容器调用为 UB，不返回值）             |
| **通用修改** | `insert(pos, ...)`                             | `iterator`（首个新元素）      | $O(n)$               | 在 `pos` 前插单个 / `n` 个 / 区间 / 列表（优先搬短侧）  |
|              | `emplace(pos, args...)`                        | `iterator`（新元素）          | $O(n)$               | 在 `pos` 前原地构造单个元素                             |
|              | `erase(pos)` / `erase(f, l)`                   | `iterator`（被删后继）        | $O(n)$               | 删单个或 `[f, l)` 区间，返回新后继有效迭代器            |
|              | `clear()` / `swap(other)`                      | `void`                        | $O(n)$ / **$O(1)$**  | 清空所有元素 / $O(1)$ 交换底层控制指针                  |
| **配置器**   | `get_allocator()`                              | `allocator_type`              | $O(1)$               | 返回空间配置器副本                                      |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=`                    | `bool`（C++20 `<=>`）         | $O(n)$               | 字典序比较                                              |
|              | `std::swap(a, b)`                              | `void`                        | $O(1)$               | 等价于 `a.swap(b)`                                      |
|              | `std::erase` / `std::erase_if`                 | `size_type`（删除数）         | $O(n)$               | **C++20** 一行按值 / 按条件批量删除                     |

---

## 二、构造、赋值、元素访问与容量函数详解

- **6 种构造 + `assign`** 与 [`std::vector`](/blog/posts/cpp-stl-vector-complete-guide/) 完全对称（同样遵循「数量用 `()`、列举元素用 `{}`」与 C++17 CTAD `std::deque d{1, 2, 3};`）；
- **为何没有 `data()`**：元素分散在多个 Chunk 中，物理上不全局连续，因此**严禁对 `&d[0] + i` 做指针算术或传给 `memcpy`**；
- **为何没有 `capacity()` 和 `reserve()`**：首尾扩张只需挂接新 Chunk，永不搬移旧元素，无需预留单一连续容量；如需释放收缩后的空块可调用 `d.shrink_to_fit()` 或 `std::deque<T>().swap(d)`。

```cpp title="构造、访问、排序与容量函数常用写法速查"
#include <algorithm>
#include <deque>
#include <iostream>
#include <stdexcept>

int main() {
    std::deque<int> d1(4, 10);            // [10, 10, 10, 10]
    std::deque d2{30, 10, 50, 20, 40};    // C++17 CTAD -> std::deque<int>
    d1.assign(d2.begin(), d2.begin() + 3); // [30, 10, 50]

    d2[0] = 35;
    std::cout << "front=" << d2.front() << ", back=" << d2.back() << '\n';
    try {
        (void)d2.at(99);
    } catch (const std::out_of_range& e) {
        std::cout << "at() caught: " << e.what() << '\n';
    }

    // 完整支持随机访问算法 std::sort 与反向迭代
    std::sort(d2.begin(), d2.end());
    d2.resize(3);
    d2.shrink_to_fit();
    std::cout << "top 3 desc: ";
    for (auto it = d2.crbegin(); it != d2.crend(); ++it) std::cout << *it << ' ';
    std::cout << "\nd1.size=" << d1.size() << '\n';
    return 0;
}
```

---

## 三、双端与中间修改器函数详解

- **双端 $O(1)$ 六件套**：`push_front` / `emplace_front` / `pop_front` + `push_back` / `emplace_back` / `pop_back`（C++17 起 `emplace_front` 与 `emplace_back` 均返回新元素引用 `T&`）；
- **中间 `insert` / `emplace` / `erase`**：重载与返回值与 `std::vector` 一致（均返回新元素或后继有效迭代器），底层优先搬移较短一侧但仍为 $O(n)$；
- **批量按值 / 按条件删除**：C++20 直接写 `std::erase(d, val)` / `std::erase_if(d, pred)`；C++11–17 用 `d.erase(std::remove(...), d.end())`；
- **`swap` 与关系运算符**：`d1.swap(d2)` / `std::swap(d1, d2)` 严格 $O(1)$ 交换控制指针；6 个关系运算符按字典序比较。

```cpp title="双端原地构造、中间插删、C++20 std::erase 与 O(1) swap"
#include <deque>
#include <iostream>
#include <string>

struct Task {
    int id;
    std::string tag;
    Task(int i, std::string t) : id(i), tag(std::move(t)) {}
};

int main() {
    std::deque<Task> q;
    q.emplace_back(2, "normal");
    auto& head = q.emplace_front(1, "urgent"); // C++17 返回引用
    head.tag += "!";
    std::cout << "head=" << q.front().tag << ", tail=" << q.back().tag << '\n';
    q.pop_front();

    std::deque<int> nums{10, 20, 30, 20, 40};
    nums.insert(nums.begin() + 1, 15);         // [10, 15, 20, 30, 20, 40]
    nums.erase(nums.begin() + 2);              // 删第 1 个 20 -> [10, 15, 30, 20, 40]
#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    std::erase(nums, 20);                      // [10, 15, 30, 40]
    std::erase_if(nums, [](int x) { return x > 35; }); // [10, 15, 30]
#endif

    std::deque<int> other{10, 15, 99};
    std::cout << std::boolalpha << "(nums < other): " << (nums < other) << '\n';
    nums.swap(other);
    std::cout << "after swap, nums.back() = " << nums.back() << '\n';
    return 0;
}
```

---

## 四、分段连续底层模型与独特失效规则速查

### 4.1 中控数组 + 定长缓冲区模型

```text
中控数组 Map（存各块指针 T**）
+------+------+------+------+------+
| null | ptr0 | ptr1 | ptr2 | null |
+------+------+------+------+------+
          |      |      |
          v      |      +-----------------------+
     [  |  |10|20]      v                       v
   Chunk 0（左空）   [30|40|50|60]          [70|80|  |  ]
                     Chunk 1                Chunk 2（右空）
```

> [!NOTE]
> 三大 STL 默认块大小差异：GCC `libstdc++` 512 字节、Clang `libc++` 4096 字节、**MSVC STL 仅 16 字节**（`sizeof(T) >= 16` 时每块仅存 1 个元素，Windows 热点纯尾插场景优先 `std::vector`）。

### 4.2 迭代器 vs 引用/指针失效规则表（面试 & 工程必背！）

| 操作                                    | 迭代器是否失效？                  | 元素指针（`T*`）与引用（`T&`）是否失效？ |
| :-------------------------------------- | :-------------------------------- | :--------------------------------------- |
| 只读操作                                | ❌ 不失效                         | ❌ 不失效                                |
| **`push_front` / `emplace_front`**      | ✅ **全部失效**（`map` 可能扩容） | ❌ **全部保持有效！（旧块原地不动）**    |
| **`push_back` / `emplace_back`**        | ✅ **全部失效**（`map` 可能扩容） | ❌ **全部保持有效！（旧块原地不动）**    |
| **`pop_front` / `pop_back`**            | 仅被删元素与 `end()` 失效         | 仅被删元素失效，其余全部有效             |
| `erase`（删首元素或尾元素）             | 仅被删元素与 `end()` 失效         | 仅被删元素失效，其余全部有效             |
| **中间 `insert` / `emplace` / `erase`** | ✅ **全部失效**                   | ✅ **全部失效**                          |
| `clear` / `shrink_to_fit` / `assign`    | ✅ **全部失效**                   | ✅ **全部失效**                          |
| `swap`                                  | ❌ 不失效（归属互换）             | ❌ 不失效（归属互换）                    |

> [!TIP]
> 正因为首尾插入永不搬迁旧元素，**`std::deque<std::mutex>` 可以直接 `emplace_back()` 存放不可拷贝、不可移动对象**，并且旧元素指针在插入上万次后依然完全有效；同时 **`std::deque<bool>` 没有 `vector<bool>` 的位压缩代理坑**。

---

## 五、经典实战：单调双端队列求滑动窗口最大值 + 避坑速查

```cpp title="std::deque 核心函数组合实战：O(n) 滑动窗口最大值"
#include <cassert>
#include <deque>
#include <iostream>
#include <vector>

std::vector<int> max_sliding_window(const std::vector<int>& nums, std::size_t k) {
    std::vector<int> res;
    std::deque<std::size_t> dq; // 单调递减下标队列
    for (std::size_t i = 0; i < nums.size(); ++i) {
        if (!dq.empty() && dq.front() + k <= i) dq.pop_front();
        while (!dq.empty() && nums[dq.back()] <= nums[i]) dq.pop_back();
        dq.push_back(i);
        if (i + 1 >= k) res.push_back(nums[dq.front()]);
    }
    return res;
}

int main() {
    auto ans = max_sliding_window({1, 3, -1, -3, 5, 3, 6, 7}, 3);
    assert((ans == std::vector<int>{3, 3, 5, 5, 6, 7}));
    for (int x : ans) std::cout << x << ' ';
    std::cout << '\n';
    return 0;
}
```

### 高频 4 坑与现代 C++ 演进

1. **误把 `&d[0]` 当连续数组传给 `memcpy` / C API**：跨块直接越界 UB；
2. **`push_front` / `push_back` 后复用旧迭代器**：记住「引用指针稳，迭代器全作废」；
3. **空队列调 `front()` / `back()` / `pop_front()` / `pop_back()`**：均是 UB，操作前必判 `!d.empty()`；
4. **现代 C++ 增量**：C++17 CTAD、`emplace_front`/`emplace_back` 返回 `T&`；C++20 `std::erase` / `std::erase_if`、`<=>`、`std::ssize`；C++23 `prepend_range` / `append_range` / `insert_range`；12 个标准成员类型与 `std::vector` 一致。

### 参考资料

- [cplusplus.com — `std::deque` Class Template Reference](https://cplusplus.com/reference/deque/deque/)
- [cplusplus.com — `std::deque::push_front` Reference](https://cplusplus.com/reference/deque/deque/push_front/)
- [cplusplus.com — `std::deque::shrink_to_fit` Reference](https://cplusplus.com/reference/deque/deque/shrink_to_fit/)
- [cplusplus.com — `std::deque::swap` Reference](https://cplusplus.com/reference/deque/deque/swap/)
