---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:59:00Z
title: "C++ STL std::stack 完全教程：容器适配器原理、为何 pop() 返回 void、底层容器选型与单调栈实战"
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
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透 LIFO 容器适配器 std::stack：从适配器模式源码封装与底层容器选型（deque vs vector vs list）切入，完整覆盖全量成员接口与非成员重载，深入解答“为何 pop() 返回 void 而非栈顶元素”的强异常安全设计哲学，梳理无迭代器与清空技巧、括号匹配与单调栈实战，以及空栈 UB、top 后 pop 悬空引用等高频避坑要点。
---

前五篇我们依次通关了 C++ STL 的五款基础序列容器（[`std::vector`](/blog/posts/cpp-stl-vector-complete-guide/)、[`std::array`](/blog/posts/cpp-stl-array-complete-guide/)、[`std::deque`](/blog/posts/cpp-stl-deque-complete-guide/)、[`std::list`](/blog/posts/cpp-stl-list-complete-guide/)、[`std::forward_list`](/blog/posts/cpp-stl-forward-list-complete-guide/)）。今天正式进入 **容器适配器（Container Adaptors）** 篇章，第一站就是最经典的后进先出结构——**`std::stack`**。

对照 [cplusplus.com 的 `std::stack` 参考文档](https://cplusplus.com/reference/stack/stack/)，首先要建立一个极其关键的认知：**`std::stack` 自己并不直接管理任何内存，它是一个纯粹的「容器适配器」**——也就是软件工程里经典的 **适配器模式（Adapter Pattern）**：把一个已有的序列容器包在肚子里，屏蔽掉它的随机访问与中间修改能力，只对外暴露严格满足 **LIFO（Last-In, First-Out，后进先出）** 的极简栈接口。

哪些容器能当 `std::stack` 的底层引擎？文档给出了清晰的能力契约——只要支持以下 **5 个操作** 即可：

- `empty()`、`size()`、`back()`、`push_back()`、`pop_back()`

标准库里满足这一契约的容器正好是三家：**`std::deque`**（默认）、**`std::vector`** 与 **`std::list`**（`std::forward_list` 缺尾部操作，`std::array` 定长不可压栈，因此都不能作为底层容器）。

| 底层容器选型                        | 默认？   | 核心优势                                                 | 潜在权衡                                                    |
| :---------------------------------- | :------- | :------------------------------------------------------- | :---------------------------------------------------------- |
| **`std::stack<T, std::deque<T>>`**  | ✅ 默认  | 增长平滑无倍增全搬尖峰；空块易回收；不需大片连续虚拟内存 | 随机块跳转略逊于 `vector`；MSVC 默认 16B 块偏小             |
| **`std::stack<T, std::vector<T>>`** | 可选     | 连续内存缓存命中率拉满；无多余分块堆分配，热点性能极佳   | 满容扩容时偶发 $O(n)$ 搬迁；不支持通过 `stack` 调 `reserve` |
| **`std::stack<T, std::list<T>>`**   | 可选     | 节点独立不搬家，单次 `push`/`pop` 稳定无扩容抖动         | 每节点多 16 字节双指针开销，缓存不友好，较少选用            |
| **直接用 `std::vector<T>` 当栈**    | 工程常见 | 兼具 `reserve()` 预分配、`clear()`、遍历调试与最高性能   | 失去编译器对 LIFO 封装的强制约束（可随意误改中间元素）      |

## Table of contents

---

## 一、类模板声明、源码封装真相与成员类型

### 1.1 类模板声明与底层源码级示意

使用 `std::stack` 需包含头文件 `<stack>`：

```cpp
#include <deque>
#include <stack>

template <class T, class Container = std::deque<T>>
class stack;
```

掀开标准库盖子，你会发现 `std::stack` 的核心实现优雅得像教科书——内部只有一个 **`protected` 成员 `Container c`**，所有对外接口几乎都是一行转发给 `c` 的尾部操作：

```cpp
// 标准库 std::stack 的核心结构示意
template <class T, class Container = std::deque<T>>
class stack {
protected:
    Container c; // 底层容器：标准明确规定命名为 c 且为 protected！

public:
    bool empty() const { return c.empty(); }
    auto size() const { return c.size(); }
    T& top() { return c.back(); }
    const T& top() const { return c.back(); }
    void push(const T& val) { c.push_back(val); }
    void push(T&& val) { c.push_back(std::move(val)); }
    template <class... Args>
    decltype(auto) emplace(Args&&... args) {
        return c.emplace_back(std::forward<Args>(args)...);
    }
    void pop() { c.pop_back(); }
    void swap(stack& other) noexcept(std::is_nothrow_swappable_v<Container>) {
        using std::swap;
        swap(c, other.c);
    }
};
```

> [!NOTE]
> `std::stack` 的所有操作都在底层容器的 **尾部（`back`）** 进行——因为 `vector`、`deque`、`list` 三家在尾部的增删全都是 $O(1)$（或摊还 $O(1)$），从而做到接口与性能的完美统一。

### 1.2 成员类型（Member Types）与 `uses_allocator`

因为 `std::stack` 不是完整容器，它**不提供 `iterator`、`const_iterator` 和 `allocator_type`**，仅公开 5 个成员类型别名（C++11 补全了 `reference` 与 `const_reference`）：

| 成员类型          | 定义                              | 说明                                 |
| :---------------- | :-------------------------------- | :----------------------------------- |
| `value_type`      | `Container::value_type`（即 `T`） | 元素类型                             |
| `container_type`  | `Container`                       | 底层容器类型（默认 `std::deque<T>`） |
| `reference`       | `Container::reference`            | C++11：元素左值引用（通常 `T&`）     |
| `const_reference` | `Container::const_reference`      | C++11：只读元素引用（`const T&`）    |
| `size_type`       | `Container::size_type`            | 无符号整型（通常 `std::size_t`）     |

此外，`<stack>` 还特化了非成员类型特征 **`std::uses_allocator<std::stack<T, Container>, Alloc>`**，使得当底层容器支持指定配置器时，`std::stack` 可以透明地接入 PMR（多态内存资源）等自定义配置器体系。

---

## 二、构造、全量 API 速查与非成员重载

### 2.1 全量成员函数与非成员重载速查表

`std::stack` 的整个 API 表面非常精悍，总共只有 7 个常规成员函数 + 构造函数 + 2 组非成员重载：

| 接口                        | 时间复杂度  | 说明                                                                    |
| :-------------------------- | :---------- | :---------------------------------------------------------------------- |
| `(constructor)`             | 取决于底层  | 默认空栈 / 从底层容器拷贝或移动构造 / C++11 配置器重载 / C++23 区间构造 |
| `empty()`                   | $O(1)$      | 判断栈是否为空（转发 `c.empty()`）                                      |
| `size()`                    | $O(1)$      | 返回元素个数（转发 `c.size()`）                                         |
| `top()`                     | $O(1)$      | 返回栈顶元素引用（转发 `c.back()`，**空栈调用是 UB**）                  |
| `push(val)`                 | 摊还 $O(1)$ | 拷贝或移动压栈（转发 `c.push_back()`）                                  |
| `emplace(args...)`          | 摊还 $O(1)$ | C++11：直接在栈顶原地构造（C++17 返回新元素引用）                       |
| `pop()`                     | $O(1)$      | 销毁并弹出栈顶元素，**返回 `void`**（**空栈调用是 UB**）                |
| `swap(other)`               | $O(1)$      | C++11：交换两个同类型栈的底层容器（与非成员 `std::swap` 等价）          |
| `==` `!=` `<` `<=` `>` `>=` | $O(n)$      | 非成员重载：直接比较底层容器（字典序，C++20 统一为 `<=>`）              |

### 2.2 构造与基础操作全量实测代码

```cpp title="std::stack 构造、底层容器切换、emplace 与关系比较"
#include <deque>
#include <iostream>
#include <list>
#include <stack>
#include <string>
#include <vector>

struct Frame {
    std::string func;
    int line;
    Frame(std::string f, int l) : func(std::move(f)), line(l) {}
};

int main() {
    // 1. 默认构造（底层 std::deque<int>）
    std::stack<int> s1;
    s1.push(10);
    s1.push(20);
    s1.push(30);

    // 2. 从已有底层容器拷贝 / 移动构造（注意：stack 不能直接写 s{1, 2, 3}！）
    std::deque<int> init_dq{1, 2, 3};
    std::stack<int> s2(init_dq);            // 拷贝 init_dq（栈顶为 3）
    std::stack<int> s3(std::move(init_dq)); // O(1) 移动接管 init_dq

    // 3. 指定 std::vector 或 std::list 作为底层容器
    std::stack<int, std::vector<int>> vec_stack;
    std::stack<int, std::list<int>> list_stack;
    vec_stack.push(100);
    list_stack.push(200);

    // 4. C++17 CTAD：直接从已有容器推导 T 与 Container 类型！
    std::vector<int> v{5, 6, 7};
    std::stack deduced_stack(v); // 自动推导为 std::stack<int, std::vector<int>>

    // 5. emplace 原地构造（C++17 返回栈顶元素引用）
    std::stack<Frame> call_stack;
    call_stack.emplace("main", 10);
    auto& top_frame = call_stack.emplace("compute", 42);
    top_frame.line = 45;

    // 6. swap 与关系比较（要求 T 和 Container 类型完全一致）
    std::cout << std::boolalpha << "(s2 == s3): " << (s2 == s3) << '\n';
    s1.swap(s2);
    std::cout << "after swap, s1.top()=" << s1.top()
              << ", s2.top()=" << s2.top() << '\n';

    // 7. 标准出栈循环（LIFO）
    std::cout << "call_stack unwind: ";
    while (!call_stack.empty()) {
        std::cout << call_stack.top().func << ':' << call_stack.top().line << ' ';
        call_stack.pop();
    }
    std::cout << '\n';
    std::cout << "deduced_stack.top()=" << deduced_stack.top()
              << ", vec_stack.top()=" << vec_stack.top()
              << ", list_stack.top()=" << list_stack.top() << '\n';
    return 0;
}
```

---

## 三、两大经典 C++ 灵魂拷问

### 3.1 为什么 `std::stack::pop()` 返回 `void`，而不直接返回栈顶元素？

几乎每个从 Python（`list.pop()`）或 Java（`Stack.pop()`）转来 C++ 的开发者都会被这个问题绊一跤：每次出栈都要写两行 `auto x = s.top(); s.pop();`，标准委员会是不是故意折腾人？

恰恰相反——这是 C++ 异常安全领域最著名的设计决策之一（由 Tom Cargill 提出、Herb Sutter 在 _Exceptional C++_ 中系统阐述）：

假设标准库把 `pop()` 设计成按值返回 `T pop()`：

```cpp
// ❌ 假想中的按值返回 pop() —— 无法做到强异常安全！
T pop() {
    T result = c.back(); // 1. 拷贝或构造返回值
    c.pop_back();        // 2. 栈顶已被销毁
    return result;       // 3. 按值返回给调用者时，若外部拷贝构造抛出异常：
                         //    栈里已经删了，调用者又没收到 -> 数据永久凭空消失！
}
```

只要元素类型 `T` 的拷贝构造可能抛出异常（例如 `std::string`、`std::vector<int>` 内存不足抛出 `std::bad_alloc`），**「修改容器状态」与「按值返回拷贝」合在同一个函数里就永远无法提供强异常安全保证（Strong Exception Guarantee）**！

因此 STL 毅然把它们一分为二：

- **`top()`**：只返回引用，不修改栈、不发生拷贝、不抛异常；
- **`pop()`**：只移除并析构栈顶，返回 `void`，不产生拷贝异常。

调用者于是可以完全掌控拷贝/移动时机：先安全取走 `T val = std::move(s.top());`（即便这里抛异常，栈依然完好无损），确认拿稳后再调用 `s.pop()`！

> [!TIP]
> **并发编程延伸**：在多线程环境里，「`top()` + `pop()` 拆成两步」会产生竞态条件（线程 A 和线程 B 同时读到同一个 `top()`，然后各自 `pop()` 导致一个元素被消费两次、另一个被直接丢弃）。因此手写线程安全栈时，常规做法是**在加锁内部合并为 `bool try_pop(T& out)` 或 `std::shared_ptr<T> try_pop()`**。

### 3.2 为什么默认底层是 `std::deque`，而不是 `std::vector`？

1. **避免大栈倍增扩容尖峰**：`std::vector` 满容时要向操作系统申请一大块连续内存并搬迁全部旧元素；`std::deque` 按固定 Chunk 增量扩张，峰值延迟更平稳；
2. **更容易回收缩栈后的内存**：`std::vector` 即使全部 `pop_back` 清空，`capacity()` 也丝毫不减；`std::deque` 在弹出整块空 Chunk 后可以直接释放对应缓冲区；
3. **何时主动换成 `std::stack<T, std::vector<T>>`？**
   在 Windows + MSVC 下，由于 MSVC 的 `std::deque` 默认块大小只有 16 字节（见上一篇 [`std::deque` 教程](/blog/posts/cpp-stl-deque-complete-guide/)），高频压栈大对象时反而可能引入大量小块堆分配——此时显式指定 **`std::stack<T, std::vector<T>>`** 往往快得多！

---

## 四、没有 `clear()` 也没有迭代器？实用工程技巧

### 4.1 如何一行清空 `std::stack`？

`std::stack` 没有 `clear()` 成员函数，清空栈有两种惯用写法：

```cpp
// ✅ 方式 1（现代 C++ 最简洁）：赋空对象（C++11 移动赋值，干净释放全部内存）
s = {};

// ✅ 方式 2（经典通用）：与临时空栈 O(1) swap
std::stack<int>().swap(s);
```

### 4.2 为什么没有 `begin()`/`end()`？实在想调试查看栈内容怎么办？

刻意不提供迭代器，就是为了**从语法层面封死破坏 LIFO 纪律的后门**。

如果仅用于调试日志打印，通常直接传值拷一份副本边 `top()` 边 `pop()`；而如果确实需要定制一个可查看底层数据的调试栈，还可以合法利用标准明确承诺的 **`protected: Container c`** 成员通过继承访问：

```cpp title="利用标准 protected Container c 实现只读调试视图（仅建议用于调试/扩展）"
#include <iostream>
#include <stack>

template <typename T, typename Container = std::deque<T>>
class InspectableStack : public std::stack<T, Container> {
public:
    using std::stack<T, Container>::stack; // 继承全部构造函数

    const Container& underlying() const noexcept {
        return this->c; // 合法访问标准规定的 protected 成员 c
    }
};

int main() {
    InspectableStack<int> st;
    st.push(10);
    st.push(20);
    st.push(30);

    std::cout << "bottom -> top: ";
    for (int x : st.underlying()) {
        std::cout << x << ' ';
    }
    std::cout << '\n';
    return 0;
}
```

---

## 五、两大经典算法实战

### 5.1 括号匹配（LIFO 最直观语义）

编译器词法/语法检查、JSON/XML 解析器最核心的基础动作就是用栈匹配最近未闭合的左括号：

```cpp title="std::stack 实战 1：有效括号匹配"
#include <cassert>
#include <iostream>
#include <stack>
#include <string_view>

bool is_valid_brackets(std::string_view s) {
    std::stack<char> st;
    for (char ch : s) {
        if (ch == '(' || ch == '[' || ch == '{') {
            st.push(ch);
        } else if (ch == ')' || ch == ']' || ch == '}') {
            if (st.empty()) return false;
            char open = st.top();
            st.pop();
            if ((ch == ')' && open != '(') ||
                (ch == ']' && open != '[') ||
                (ch == '}' && open != '{')) {
                return false;
            }
        }
    }
    return st.empty();
}

int main() {
    assert(is_valid_brackets("({[]})"));
    assert(!is_valid_brackets("([)]"));
    assert(!is_valid_brackets("((("));
    std::cout << "bracket matching passed!\n";
    return 0;
}
```

### 5.2 单调栈（Monotonic Stack）：$O(n)$ 求「每日温度 / 下一个更高温度」

单调栈是面试与算法竞赛中最高频的栈技巧之一：给定每日温度数组，求出每天至少要等多少天才能遇到更高温度。维护一个**栈底到栈顶温度单调递减的下标栈**，每当遇到更热的一天，就不断弹出比它冷的历史日期结算答案——每个下标最多入栈一次、出栈一次，总复杂度严格 **$O(n)$**：

```cpp title="std::stack 实战 2：单调栈 O(n) 解决每日温度问题"
#include <cassert>
#include <iostream>
#include <stack>
#include <vector>

std::vector<int> daily_temperatures(const std::vector<int>& temps) {
    std::vector<int> ans(temps.size(), 0);
    // 选用 std::vector 作为底层容器，缓存局部性极佳
    std::stack<std::size_t, std::vector<std::size_t>> st;

    for (std::size_t i = 0; i < temps.size(); ++i) {
        while (!st.empty() && temps[i] > temps[st.top()]) {
            std::size_t prev_day = st.top();
            st.pop();
            ans[prev_day] = static_cast<int>(i - prev_day);
        }
        st.push(i);
    }
    return ans;
}

int main() {
    std::vector<int> temps{73, 74, 75, 71, 69, 72, 76, 73};
    auto wait = daily_temperatures(temps);
    std::vector<int> expected{1, 1, 4, 2, 1, 1, 0, 0};
    assert(wait == expected);

    for (int d : wait) std::cout << d << ' ';
    std::cout << '\n';
    return 0;
}
```

---

## 六、实战高频避坑清单与现代 C++ 演进速查

### 6.1 使用 `std::stack` 最容易踩的 4 个高频坑

#### 坑 1：拿到 `top()` 的引用后立刻 `pop()` 再使用 → 经典悬空引用 UB！

```cpp
// ❌ 致命错误：top() 返回的是引用，pop() 立刻析构了该元素，val 变成悬空引用！
// const auto& val = st.top();
// st.pop();
// use(val); // 💥 未定义行为！

// ✅ 正确：先值拷贝或 std::move 出来，再 pop()
auto val = std::move(st.top());
st.pop();
```

#### 坑 2：对空栈调用 `top()` 或 `pop()`

`top()` 和 `pop()` **绝不会抛出异常**，空栈调用直接触发未定义行为（Debug 模式下断言崩溃，Release 模式下静默越界踩内存）。调用前永远记得先检查 **`if (!st.empty())`**。

#### 坑 3：企图直接用花括号列表初始化 `std::stack<int> s{1, 2, 3};`

`std::stack` **没有接受 `std::initializer_list` 的构造函数**！直接写 `std::stack<int> s{1, 2, 3};` 会编译失败——必须写成从临时底层容器构造：

```cpp
std::stack<int> s({1, 2, 3});                // ✅ 构造临时 deque{1, 2, 3} 后移动给 stack（栈顶为 3）
std::stack<int, std::vector<int>> sv({1, 2, 3}); // ✅ 同理
```

#### 坑 4：忘了 `std::stack` 没有 `reserve()`，高频压栈却没选好工具

如果业务场景提前知道要压入 10 万个元素且对延迟极度敏感：

- 可以先对 `std::vector<T> buf; buf.reserve(100'000);`，再通过 `std::stack<T, std::vector<T>> s(std::move(buf));` 把预分配好容量的 `vector` 零拷贝移交给 `std::stack`！
- 或者干脆直接用 `std::vector<T>` 配合 `push_back` / `back` / `pop_back`。

---

### 6.2 现代 C++（C++11 ~ C++23）对 `std::stack` 的演进速查

[cplusplus.com](https://cplusplus.com/reference/stack/stack/) 主要停留在 C++11/14，下表补齐现代 C++ 的全部增量：

| 标准版本  | 新增特性                                            | 实用价值                                                               |
| :-------- | :-------------------------------------------------- | :--------------------------------------------------------------------- |
| **C++11** | `emplace()`、`swap()`、移动构造、`uses_allocator`   | 支持栈顶原地构造、$O(1)$ 交换与自定义配置器体系                        |
| **C++17** | CTAD 与 `emplace()` 返回底层 `reference`            | `std::stack s(vec);` 自动推导底层容器；`auto& x = s.emplace(...)`      |
| **C++20** | 三路比较 `<=>`                                      | 统一 6 个关系运算符的合成逻辑                                          |
| **C++23** | 迭代器区间构造、`std::from_range`、`push_range(rg)` | 直接 `std::stack<int> s(v.begin(), v.end());` 或批量 `s.push_range(v)` |

---

### 参考资料

- [cplusplus.com — `std::stack` Class Template Reference](https://cplusplus.com/reference/stack/stack/)
- [cplusplus.com — `std::stack::stack` Constructor Reference](https://cplusplus.com/reference/stack/stack/stack/)
- [cplusplus.com — `std::stack::emplace` Reference](https://cplusplus.com/reference/stack/stack/emplace/)
- [cplusplus.com — `std::stack::pop` Reference](https://cplusplus.com/reference/stack/stack/pop/)
