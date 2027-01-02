---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:59:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::stack 速查与实战手册：全量成员函数、底层容器选型、异常安全与单调栈模板"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 栈
  - 现代 C++
  - 设计模式
series:
  name: C++
  group: STL 容器适配器
  groupOrder: 4
  order: 1
description: 面向日常查阅与实战的 std::stack 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，逐类详解构造与底层容器切换（deque/vector/list）、push/emplace/top/pop/swap 重载与返回值、为何 pop() 返回 void 的强异常安全原理、无迭代器与清空技巧、单调栈实战模板及高频避坑要点。
---

```cpp
#include <stack>

template <class T, class Container = std::deque<T>>
class stack;
```

- **底层结构**：容器适配器（Adapter Pattern），内部持有受保护成员 `Container c`，默认封装 [`std::deque<T>`](/blog/posts/cpp-stl-deque-complete-guide/)，可替换为 [`std::vector<T>`](/blog/posts/cpp-stl-vector-complete-guide/) 或 [`std::list<T>`](/blog/posts/cpp-stl-list-complete-guide/)。
- **核心复杂度**：压栈 `push`/`emplace` $O(1)$（`vector` 底层为摊还 $O(1)$）· 弹栈 `pop` $O(1)$ · 访问栈顶 `top` $O(1)$ · `size`/`empty` $O(1)$。
- **迭代器支持**：**刻意不提供任何迭代器**（无 `begin()` / `end()`，不可用于范围 `for`），强制维护 LIFO（后进先出）纪律。
- **一句话选型**：需要严格 LIFO 语义（表达式求值、括号匹配、DFS 非递归、撤销栈、单调栈）时使用；若需预分配 `reserve()` 或遍历历史记录，直接用 `std::vector` 充当栈更顺手。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::stack`](https://cplusplus.com/reference/stack/stack/)，列出全部成员函数、非成员函数与成员类型，便于随时速查。

| 分类         | 函数 / 语法                  | 底层转发调用              | 返回值                                      | 复杂度        | 一句话说明                                                |
| :----------- | :--------------------------- | :------------------------ | :------------------------------------------ | :------------ | :-------------------------------------------------------- |
| **构造赋值** | `stack(...)`                 | 构造 `c`                  | —                                           | $O(1)$/$O(n)$ | 默认 / 拷贝或移动底层容器 / 区间（C++23）/ 拷贝与移动构造 |
|              | `operator=`                  | `c = other.c`             | `stack&`                                    | $O(n)$/$O(1)$ | 拷贝 / 移动赋值                                           |
| **元素访问** | `st.top()`                   | `c.back()`                | `T&` / `const T&`                           | $O(1)$        | 返回栈顶元素引用（**可原地修改**；**空栈调用是 UB**）     |
| **容量查询** | `st.empty()`                 | `c.empty()`               | `bool`                                      | $O(1)$        | 判断栈是否为空（调用 `top`/`pop` 前必判）                 |
|              | `st.size()`                  | `c.size()`                | `size_type`                                 | $O(1)$        | 返回栈中当前元素个数                                      |
| **修改器**   | `st.push(val)`               | `c.push_back(val)`        | `void`                                      | 摊还 $O(1)$   | 压入已有对象（左值拷贝，右值移动）                        |
|              | `st.emplace(args...)`        | `c.emplace_back(args...)` | `void` / C++17 **`decltype(auto)`**（`T&`） | 摊还 $O(1)$   | 用构造参数在栈顶原地构造（C++11）                         |
|              | `st.push_range(rg)`          | 批量尾插                  | `void`                                      | $O(k)$        | **C++23** 一次压入整个范围中的元素                        |
|              | `st.pop()`                   | `c.pop_back()`            | **`void`**                                  | $O(1)$        | 析构并弹出栈顶（**不返回值**；**空栈调用是 UB**）         |
|              | `st.swap(other)`             | `swap(c, other.c)`        | `void`                                      | $O(1)$        | 交换两栈底层容器（C++11，需底层容器类型一致）             |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=`  | 比较 `lhs.c` 与 `rhs.c`   | `bool`（C++20 `<=>`）                       | $O(n)$        | 按底层容器逐元素 / 字典序比较                             |
|              | `std::swap(a, b)`            | `a.swap(b)`               | `void`                                      | $O(1)$        | 非成员交换（C++11）                                       |
| **特化支持** | `std::uses_allocator<stack>` | —                         | `true_type`（底层支持时）                   | —             | 支持 `scoped_allocator_adaptor` 等配置器透传（C++11）     |

> [!NOTE]
> **没有 `clear()` 也没有 `reserve()`**：`std::stack` 刻意未暴露 `clear()`、`reserve()` 与迭代器。清空标准写法为 **`st = {};`** 或 `std::stack<T>().swap(st);`（$O(1)$ 换空并释放原内存，比循环 `pop()` 更彻底）。

---

## 二、构造方式与底层容器选型详解

### 2.1 底层容器契约与三选一对比

凡是提供 **`empty()`、`size()`、`back()`、`push_back()`、`pop_back()`** 五个接口的序列容器，都可作为 `std::stack` 的第二个模板参数 `Container`：

| 底层容器选型                        | 默认？   | 核心优势                                             | 潜在权衡                                          |
| :---------------------------------- | :------- | :--------------------------------------------------- | :------------------------------------------------ |
| **`std::stack<T, std::deque<T>>`**  | ✅ 默认  | 增长平滑无倍增全搬尖峰；空块易回收；不需大片连续内存 | 分块寻址略逊于 `vector`；MSVC 默认小块偏碎        |
| **`std::stack<T, std::vector<T>>`** | 高频可选 | 连续内存缓存命中率最高；零分块开销，算法题与热点首选 | 满容倍增时偶发 $O(n)$ 搬迁；不能通过 `stack` 预留 |
| **`std::stack<T, std::list<T>>`**   | 特殊场景 | 单次压栈/弹栈绝对 $O(1)$，绝无扩容抖动               | 每节点多 2 根指针开销且内存碎片化                 |

> `std::array`（定长无 `push_back`/`pop_back`）与 `std::forward_list`（单向无 `back`/`push_back`）均**不能**作为底层容器。

### 2.2 全部构造重载（含容器接管、CTAD 与 C++23 区间构造）

| 重载形式                   | 写法示例                                               | 说明                                                              |
| :------------------------- | :----------------------------------------------------- | :---------------------------------------------------------------- |
| 1. 默认构造                | `std::stack<int> s;`                                   | 默认构造空底层容器                                                |
| 2. 从已有容器拷贝构造      | `std::stack<int, std::vector<int>> s(vec);`            | 拷贝 `vec` 作为初始栈，**`vec.back()` 成为栈顶**                  |
| 3. 从已有容器移动构造      | `std::stack<int, std::vector<int>> s(std::move(vec));` | $O(1)$ 零拷贝接管 `vec`（可先 `vec.reserve(N)` 再移入 `stack`！） |
| 4. CTAD 推导（C++17）      | `std::stack s(vec);`                                   | 自动推导为 `std::stack<int, std::vector<int>>`                    |
| 5. 迭代器区间构造（C++23） | `std::stack<int> s(v.begin(), v.end());`               | 直接由 `[first, last)` 构造                                       |
| 6. 范围构造（C++23）       | `std::stack<int> s(std::from_range, v);`               | 配合 `<ranges>` 构造                                              |

> [!TIP]
> **给 `stack` 间接做 `reserve()` 的标准技巧**：先构造 `std::vector<T> buf; buf.reserve(10000);`，再用 `std::stack<T, std::vector<T>> st(std::move(buf));` 零拷贝接管，即可提前锁死容量、彻底消除压栈扩容抖动。

```cpp title="构造重载、底层容器切换与 reserve 接管技巧"
#include <deque>
#include <iostream>
#include <list>
#include <stack>
#include <utility>
#include <vector>

int main() {
    // 1. 默认底层 std::deque<int>
    std::stack<int> s1;
    s1.push(10);
    s1.push(20);

    // 2. 用已有容器初始化（末尾元素成为栈顶）
    std::deque<int> dq{1, 2, 3};
    std::stack<int> s2(dq);  // 栈顶为 3

    // 3. vector 预留容量后 O(1) 移入 stack + C++17 CTAD
    std::vector<int> buf;
    buf.reserve(1024);
    buf.push_back(100);
    buf.push_back(200);
    std::stack s3(std::move(buf));  // 推导为 std::stack<int, std::vector<int>>

    // 4. 切换为 list 底层
    std::stack<int, std::list<int>> s4;
    s4.push(7);

    std::cout << "s1.top=" << s1.top() << ", s2.top=" << s2.top()
              << ", s3.top=" << s3.top() << ", s4.top=" << s4.top() << '\n';
    return 0;
}
```

---

## 三、核心成员函数详解（`top` / `push` / `emplace` / `pop` / `swap`）

### 3.1 `top()`：可原地修改的栈顶引用

- 签名：`reference top();` / `const_reference top() const;`
- **`top()` 返回引用而非副本**：非 `const` 栈可直接 `st.top() += 10;` 或 `st.top().append("!");` 原地修改栈顶，无需「弹出 → 修改 → 重压」。
- **空栈调用 `top()` 是未定义行为（UB）**，不抛异常，往往直接崩溃。

### 3.2 `push()` vs `emplace()`

| 函数                   | 重载 / 返回值（C++17+）          | 区别与选型                                                       |
| :--------------------- | :------------------------------- | :--------------------------------------------------------------- |
| `push(const T& val)`   | `void`                           | 拷贝已有左值到栈顶                                               |
| `push(T&& val)`        | `void`                           | 移动已有右值到栈顶（C++11）                                      |
| `emplace(Args&&... a)` | C++11–14 `void`；C++17+ **`T&`** | 直接在底层容器尾部原地构造，省去临时对象；C++17 起返回新栈顶引用 |

### 3.3 `pop()`：为什么必须返回 `void`？

很多从 Java / Python 转来的开发者疑惑：为什么弹出元素要分两步 `auto x = std::move(st.top()); st.pop();`？

这是 C++ 异常安全设计（Tom Cargill / Herb Sutter 经典结论）的必然选择：若把 `pop()` 写成 `T pop()`，函数内部必须**先移除并析构栈顶，再把返回值拷贝/移动到调用方**。一旦 `T` 的拷贝构造在返回瞬间抛出异常，调用方没拿到值，原栈顶又已经被销毁了——**数据永久丢失，无法满足强异常安全保证（Strong Exception Guarantee）**。

拆分为「只读/移出 `top()` + 只弹不返 `pop()`」后：拷贝抛异常时栈完好无损；不需要值时直接 `pop()` 也避免了一次多余拷贝。

> [!WARNING]
> **切忌把 `top()` 的引用跨过 `pop()` 使用！**
>
> ```cpp
> const std::string& ref = st.top();
> st.pop();            // 栈顶对象已被析构，ref 立刻变成悬空引用！
> // std::cout << ref; // 未定义行为（Use-After-Free）
> ```
>
> **正确取走并弹出写法**：`auto val = std::move(st.top()); st.pop();`

### 3.4 `swap()` 与非成员关系运算符

- `st1.swap(st2)` / `std::swap(st1, st2)`：直接交换底层容器 `c`，对 `deque` / `vector` / `list` 均为 **$O(1)$**，要求两个栈的元素类型和底层容器类型完全一致。
- `==`、`!=`、`<`、`<=`、`>`、`>=`（C++20 `<=>`）：直接转发给底层容器按元素逐个比较（从栈底向栈顶方向比较）。

```cpp title="top 原地修改、emplace 返回值、安全出栈与比较操作"
#include <iostream>
#include <stack>
#include <string>
#include <utility>

struct Frame {
    std::string fn;
    int line;
    Frame(std::string f, int l) : fn(std::move(f)), line(l) {}
};

int main() {
    std::stack<Frame> call_stack;

    // C++17 起 emplace 直接返回新栈顶引用
    Frame& f = call_stack.emplace("main", 10);
    f.line = 12;  // 原地修改

    call_stack.emplace("parse", 42);
    call_stack.top().fn += "_v2";  // top() 也可原地改

    // 安全取走并弹栈（移动避免深拷贝）
    while (!call_stack.empty()) {
        Frame top_val = std::move(call_stack.top());
        call_stack.pop();
        std::cout << top_val.fn << ":" << top_val.line << '\n';
    }

    // 关系比较与一键清空
    std::stack<int> a, b;
    a.push(1); a.push(2);
    b.push(1); b.push(3);
    std::cout << "a < b: " << (a < b) << '\n';

    a = {};  // O(1) 清空并释放底层内存
    std::cout << "after clear, a.empty(): " << a.empty() << '\n';
    return 0;
}
```

---

## 四、底层封装模型与调试/清空技巧

### 4.1 标准库源码本质（适配器骨架）

标准强制规定 `std::stack` 内部拥有一个名为 **`c`** 的 **`protected`** 成员变量：

```cpp
template <class T, class Container = std::deque<T>>
class stack {
protected:
    Container c;  // 唯一数据成员（受保护，允许派生类访问）
public:
    using container_type  = Container;
    using value_type      = typename Container::value_type;
    using size_type       = typename Container::size_type;
    using reference       = typename Container::reference;
    using const_reference = typename Container::const_reference;

    bool empty() const             { return c.empty(); }
    size_type size() const         { return c.size(); }
    reference top()                { return c.back(); }
    void push(const value_type& x) { c.push_back(x); }
    void pop()                     { c.pop_back(); }
};
```

### 4.2 仅在调试时窥视栈内容（只读继承 `protected c`）

如果调试日志需要打印栈中所有元素，又不想破坏性逐个 `pop()`，可定义一个轻量辅助适配器只读暴露 `c`（注意：`std::stack` 无虚析构函数，**切勿通过基类指针 `delete` 派生类**）：

```cpp
template <class T, class C = std::deque<T>>
struct InspectableStack : std::stack<T, C> {
    const C& underlying() const noexcept { return this->c; }
};
```

---

## 五、高频实战：单调栈（下一个更大元素模板）

单调栈是算法面试与工程预处理中最高频的 `std::stack` 场景——维护栈内元素对应值严格单调递减，每个下标至多入栈一次、出栈一次，总时间复杂度严格 **$O(n)$**（此处选用 `std::vector<int>` 作底层容器以获得最佳缓存局部性）：

```cpp title="单调栈模板：O(n) 求每个元素右侧第一个更大值的距离"
#include <iostream>
#include <stack>
#include <vector>

std::vector<int> daily_temperatures(const std::vector<int>& temps) {
    const int n = static_cast<int>(temps.size());
    std::vector<int> ans(n, 0);
    std::stack<int, std::vector<int>> mono;  // 存下标，对应温度单调递减

    for (int i = 0; i < n; ++i) {
        while (!mono.empty() && temps[i] > temps[mono.top()]) {
            int prev = mono.top();
            mono.pop();
            ans[prev] = i - prev;
        }
        mono.push(i);
    }
    return ans;
}

int main() {
    std::vector<int> t{73, 74, 75, 71, 69, 72, 76, 73};
    auto res = daily_temperatures(t);
    for (int d : res) std::cout << d << ' ';  // 1 1 4 2 1 1 0 0
    std::cout << '\n';
    return 0;
}
```

---

## 六、高频避坑与现代 C++（C++17–23）速览

| 坑点 / 演进                  | 说明与正确做法                                                                    |
| :--------------------------- | :-------------------------------------------------------------------------------- |
| **空栈调用 `top()`/`pop()`** | 直接 UB，务必先判 `if (!st.empty())`                                              |
| **`top()` 引用跨越 `pop()`** | `pop()` 后原栈顶已析构；取值请先 `auto x = std::move(st.top());` 再 `st.pop();`   |
| **想清空/预留容量却找不到**  | 清空用 `st = {};`；预留用先 `vec.reserve(N)` 再 `std::stack s(std::move(vec));`   |
| **递归太深爆调用栈**         | 把递归函数状态打包成 `struct Frame` 压入堆上 `std::stack`，消除默认几 MB 的栈溢出 |
| **C++17 改进**               | `emplace()` 返回新栈顶引用 `decltype(auto)`；CTAD 支持 `std::stack s(vec);`       |
| **C++23 改进**               | 新增迭代器对构造、`std::from_range` 构造与 `push_range(rg)` 批量压栈              |

---

## 参考资料

1. [cplusplus.com — `std::stack` 官方参考文档](https://cplusplus.com/reference/stack/stack/)
2. [cplusplus.com — `std::stack::stack` 构造函数参考](https://cplusplus.com/reference/stack/stack/stack/)
3. [cplusplus.com — `std::stack::emplace` 与 `pop` 参考](https://cplusplus.com/reference/stack/stack/emplace/)
4. 本专栏前序关联篇：[std::deque 速查手册](/blog/posts/cpp-stl-deque-complete-guide/)、[std::vector 速查手册](/blog/posts/cpp-stl-vector-complete-guide/)、[std::queue 速查手册](/blog/posts/cpp-stl-queue-complete-guide/)
