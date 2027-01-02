---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:59:30Z
title: "C++ STL std::queue 完全教程：FIFO 容器适配器、为何不能用 vector 做底层、BFS 最短路与线程安全任务队列实战"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 队列
  - 多线程
  - 现代 C++
series:
  name: C++
  group: STL 容器适配器
  groupOrder: 4
  order: 2
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，全面讲透 FIFO 容器适配器 std::queue：深入拆解底层容器 6 项操作契约与为何不能使用 std::vector 的模板延迟实例化细节，覆盖全量成员接口、front/back 原地修改与 emplace/swap/关系运算符，并结合两大核心实战——BFS 网格最短路径与基于 mutex + condition_variable 的线程安全生产者-消费者队列——总结高频避坑与 C++23 演进。
---

在上一篇 [`std::stack` 完全教程](/blog/posts/cpp-stl-stack-complete-guide/) 里，我们认识了遵循后进先出（LIFO）的栈适配器。今天继续深入容器适配器家族的第二位成员——遵循 **先进先出（FIFO，First-In, First-Out）** 纪律的 **`std::queue`**。

对照 [cplusplus.com 的 `std::queue` 参考文档](https://cplusplus.com/reference/queue/queue/)，`std::queue` 同样自己不直接管理内存，而是把一个底层序列容器封装在内部，只开放 **「队尾入队（`push` / `emplace` → `push_back`）、队头出队（`pop` → `pop_front`）」** 的受限接口。

与 `std::stack` 只需底层支持尾部操作不同，`std::queue` 要求底层容器同时高效支持头尾两端的 **6 个操作**：

- `empty()`、`size()`、`front()`、`back()`、`push_back()`、`pop_front()`

因此，STL 中只有 **`std::deque`**（默认）和 **`std::list`** 真正满足 `std::queue` 的契约——**`std::vector` 因为没有 `pop_front()`，无法作为 `std::queue` 的底层容器**！

| 选型对比                            | 底层容器 / 机制         | 核心优势                                       | 适用场景 / 权衡                                        |
| :---------------------------------- | :---------------------- | :--------------------------------------------- | :----------------------------------------------------- |
| **`std::queue<T, std::deque<T>>`**  | ✅ 默认（分段连续数组） | 头尾 $O(1)$、比链表缓存友好、无节点双指针膨胀  | 绝大多数 BFS、任务队列与事件缓冲的首选                 |
| **`std::queue<T, std::list<T>>`**   | 可选（双向链表）        | 单次入队/出队时间绝对稳定，绝无中控数组扩容    | 对尾延迟极端敏感或大对象频繁队列间搬移                 |
| **`std::queue<T, std::vector<T>>`** | ❌ **不可行**           | —                                              | `vector` 缺少 `pop_front()`，调用 `pop()` 直接编译报错 |
| **直接使用 `std::deque<T>`**        | 完整序列容器            | 除 FIFO 外还支持遍历查看、随机访问与 `clear()` | 需要查看队列中间状态或双端操作时使用                   |

> [!NOTE]
> 头文件 `<queue>` 中其实定义了两个适配器：本文讲解的是严格按入队顺序先进先出的 **`std::queue`**；如果需求是「按优先级高低出队（最大堆/最小堆）」，则应使用同一头文件中的 **`std::priority_queue`**。

## Table of contents

---

## 一、类模板声明、内部封装模型与成员类型

### 1.1 类模板声明与源码级封装示意

使用 `std::queue` 只需包含头文件 `<queue>`：

```cpp
#include <deque>
#include <queue>

template <class T, class Container = std::deque<T>>
class queue;
```

和 `std::stack` 如出一辙，标准规定 `std::queue` 内部持有受保护成员 **`protected: Container c`**，对外接口全部是一行精准转发：

```cpp
// 标准库 std::queue 的核心结构示意
template <class T, class Container = std::deque<T>>
class queue {
protected:
    Container c; // 底层容器（默认 std::deque<T>）

public:
    bool empty() const { return c.empty(); }
    auto size() const { return c.size(); }
    T& front() { return c.front(); }             // 队头（最早入队、下一个将出队）
    const T& front() const { return c.front(); }
    T& back() { return c.back(); }               // 队尾（最新刚入队的元素）
    const T& back() const { return c.back(); }
    void push(const T& val) { c.push_back(val); }
    void push(T&& val) { c.push_back(std::move(val)); }
    template <class... Args>
    decltype(auto) emplace(Args&&... args) {
        return c.emplace_back(std::forward<Args>(args)...);
    }
    void pop() { c.pop_front(); }                // 从底层容器头部弹出！
    void swap(queue& other) noexcept(std::is_nothrow_swappable_v<Container>) {
        using std::swap;
        swap(c, other.c);
    }
};
```

### 1.2 成员类型（Member Types）与 `uses_allocator`

同样不提供迭代器与 `allocator_type`，仅暴露 5 个成员类型（并特化了非成员类型特征 `std::uses_allocator<std::queue<T, Container>, Alloc>`）：

| 成员类型          | 定义                           | 说明                                 |
| :---------------- | :----------------------------- | :----------------------------------- |
| `value_type`      | `Container::value_type`（`T`） | 元素类型                             |
| `container_type`  | `Container`                    | 底层容器类型（默认 `std::deque<T>`） |
| `reference`       | `Container::reference`         | C++11：元素左值引用（通常 `T&`）     |
| `const_reference` | `Container::const_reference`   | C++11：只读元素引用（`const T&`）    |
| `size_type`       | `Container::size_type`         | 无符号整型（通常 `std::size_t`）     |

---

## 二、全量 API 速查与基础实测代码

### 2.1 全量成员函数与非成员重载速查表

相比 `std::stack`，`std::queue` 多了一个访问队尾元素的 `back()`（队头叫 `front()` 而非 `top()`）：

| 接口                        | 时间复杂度  | 说明                                                                |
| :-------------------------- | :---------- | :------------------------------------------------------------------ |
| `(constructor)`             | 取决于底层  | 默认空队列 / 从底层容器拷贝或移动构造 / 配置器重载 / C++23 区间构造 |
| `empty()`                   | $O(1)$      | 判断队列是否为空                                                    |
| `size()`                    | $O(1)$      | 返回队列中元素个数                                                  |
| `front()`                   | $O(1)$      | 访问**队头**（最老元素）的可读写引用（**空队列调用是 UB**）         |
| `back()`                    | $O(1)$      | 访问**队尾**（最新元素）的可读写引用（**空队列调用是 UB**）         |
| `push(val)`                 | 摊还 $O(1)$ | 拷贝或移动插入到队尾（转发 `c.push_back()`）                        |
| `emplace(args...)`          | 摊还 $O(1)$ | C++11：直接在队尾原地构造（C++17 返回新元素引用）                   |
| `pop()`                     | $O(1)$      | 销毁并弹出**队头**元素，返回 `void`（**空队列调用是 UB**）          |
| `swap(other)`               | $O(1)$      | C++11：交换两个同类型队列的底层容器（与非成员 `std::swap` 等价）    |
| `==` `!=` `<` `<=` `>` `>=` | $O(n)$      | 非成员重载：按字典序比较底层容器（C++20 统一为 `<=>`）              |

### 2.2 构造、队头队尾修改、`emplace` 与 `swap` 实测代码

```cpp title="std::queue 构造、底层切换、front/back 修改与 FIFO 消费"
#include <deque>
#include <iostream>
#include <list>
#include <queue>
#include <string>

struct Job {
    int id;
    std::string desc;
    Job(int i, std::string d) : id(i), desc(std::move(d)) {}
};

int main() {
    // 1. 默认构造（底层 std::deque<int>）
    std::queue<int> q1;
    q1.push(10);
    q1.push(20);
    q1.push(30);

    // front() 与 back() 返回的都是可修改引用（对照 cplusplus.com 官方示例）
    q1.front() += 5;  // 队头变为 15
    q1.back() *= 2;   // 队尾变为 60

    // 2. 从已有底层容器拷贝 / 移动构造（注意不能直接写 q{1, 2, 3}）
    std::deque<int> dq{15, 20, 60};
    std::queue<int> q2(std::move(dq));
    std::cout << std::boolalpha << "(q1 == q2): " << (q1 == q2) << '\n';

    // 3. 指定 std::list 作为底层容器 & C++17 CTAD 自动推导
    std::list<int> raw_list{100, 200, 300};
    std::queue list_q(raw_list); // CTAD 推导为 std::queue<int, std::list<int>>
    std::cout << "list_q front=" << list_q.front()
              << ", back=" << list_q.back() << '\n';

    // 4. emplace 在队尾原地构造（C++17 返回新元素引用）
    std::queue<Job> jobs;
    jobs.emplace(1, "parse");
    auto& newest = jobs.emplace(2, "compile");
    newest.desc += "_cpp20";

    // 5. swap 与标准 FIFO 出队循环
    std::queue<int> q3({999});
    q1.swap(q3);
    std::cout << "after swap, q1.front()=" << q1.front()
              << ", q3.size()=" << q3.size() << '\n';

    std::cout << "jobs FIFO: ";
    while (!jobs.empty()) {
        std::cout << '[' << jobs.front().id << ':' << jobs.front().desc << "] ";
        jobs.pop();
    }
    std::cout << '\n';
    return 0;
}
```

---

## 三、深度辨析：`vector` 为何不行、如何清空与 `pop()` 异常安全

### 3.1 为什么 `std::queue<int, std::vector<int>>` 声明能编译，一调用 `pop()` 才报错？

新手偶尔会好奇试写一句 `std::queue<int, std::vector<int>> q; q.push(1);`，惊讶地发现竟然能编译通过！但只要紧接着补上一句 `q.pop();`，编译器立刻炸出类似下面的错误：

```text
error: 'pop_front': is not a member of 'std::vector<int>'
```

背后涉及两个非常经典的 C++ 机制：

1. **类模板成员函数的按需延迟实例化**：编译器只会实例化你实际调用到的成员函数，没调 `pop()` 之前，它根本不去检查 `std::vector` 有没有 `pop_front()`；
2. **STL 复杂度契约**：`std::vector` 刻意不提供 `pop_front()`，正是为了防止程序员在不知情的情况下把看似 $O(1)$ 的出队写成 $O(n)$ 的整体内存搬移。

### 3.2 一行清空 `std::queue` 与 `pop()` 为何返回 `void`

- **清空队列**：`std::queue` 同样没有 `clear()`，现代 C++ 推荐直接写 **`q = {};`**（或 `std::queue<T>().swap(q);`），一行干净释放底层容器；
- **为何 `pop()` 返回 `void`**：与上一篇 [`std::stack`](/blog/posts/cpp-stl-stack-complete-guide/) 完全出于同一原因——**强异常安全保证**。若将出队与按值返回合并，拷贝构造抛异常会导致队头数据凭空永久丢失。因此必须先 `auto val = std::move(q.front());` 取走，再 `q.pop();`。

---

## 四、两大经典实战：BFS 网格最短路径 + 线程安全任务队列

### 4.1 算法主场：BFS（广度优先搜索）求迷宫最短步数

在无权图和网格寻路问题中，**BFS（Breadth-First Search）** 借助 `std::queue` 的先进先出特性，按距离起点的步数 $0 \to 1 \to 2 \to \dots$ 逐层向外波纹式扩散——**第一次碰到终点时走过的步数，数学上严格保证是最短路径**！

```cpp title="std::queue 实战 1：BFS 求二维网格最短路径"
#include <array>
#include <cassert>
#include <iostream>
#include <queue>
#include <vector>

struct Pos {
    int r;
    int c;
};

int shortest_path(const std::vector<std::vector<int>>& grid) {
    const int rows = static_cast<int>(grid.size());
    const int cols = static_cast<int>(grid[0].size());
    if (grid[0][0] == 1 || grid[rows - 1][cols - 1] == 1) return -1;

    std::vector<std::vector<int>> dist(rows, std::vector<int>(cols, -1));
    std::queue<Pos> q;

    // ⚠️ 关键纪律：入队的同时立刻标记已访问（dist != -1），绝不能等到出队再标记！
    dist[0][0] = 0;
    q.push({0, 0});

    constexpr std::array<Pos, 4> dirs{{{-1, 0}, {1, 0}, {0, -1}, {0, 1}}};

    while (!q.empty()) {
        auto [r, c] = q.front();
        q.pop();

        if (r == rows - 1 && c == cols - 1) {
            return dist[r][c];
        }

        for (auto [dr, dc] : dirs) {
            int nr = r + dr;
            int nc = c + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols &&
                grid[nr][nc] == 0 && dist[nr][nc] == -1) {
                dist[nr][nc] = dist[r][c] + 1;
                q.push({nr, nc});
            }
        }
    }
    return -1;
}

int main() {
    // 0 表示通路，1 表示障碍物
    std::vector<std::vector<int>> grid{
        {0, 0, 1, 0},
        {1, 0, 0, 0},
        {0, 0, 1, 0},
        {0, 1, 0, 0},
    };
    int steps = shortest_path(grid);
    assert(steps == 6);
    std::cout << "BFS shortest steps = " << steps << '\n';
    return 0;
}
```

### 4.2 工程并发主场：基于 `std::queue` 的线程安全生产者-消费者队列

`std::queue` 本身**不是线程安全的**。在真实后端服务、线程池和异步日志系统中，最标准的工程用法是用 **`std::queue` + `std::mutex` + `std::condition_variable`** 封装一个带优雅停机（Graceful Shutdown）的阻塞任务队列——同时把 `front()` 与 `pop()` 合并到同一把锁内的 `wait_pop(T& out)`，彻底消除多线程竞态条件：

```cpp title="std::queue 实战 2：线程安全阻塞队列（生产者-消费者模型）"
#include <cassert>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <queue>
#include <thread>
#include <utility>

template <typename T>
class ThreadSafeQueue {
public:
    void push(T value) {
        {
            std::lock_guard<std::mutex> lock(mtx_);
            if (closed_) return;
            queue_.push(std::move(value));
        }
        cv_.notify_one();
    }

    // 阻塞等待并原子弹出队头；队列关闭且已排空时返回 false
    bool wait_pop(T& out) {
        std::unique_lock<std::mutex> lock(mtx_);
        cv_.wait(lock, [this] { return closed_ || !queue_.empty(); });
        if (queue_.empty()) return false;

        out = std::move(queue_.front());
        queue_.pop();
        return true;
    }

    void close() {
        {
            std::lock_guard<std::mutex> lock(mtx_);
            closed_ = true;
        }
        cv_.notify_all();
    }

private:
    std::mutex mtx_;
    std::condition_variable cv_;
    std::queue<T> queue_;
    bool closed_ = false;
};

int main() {
    ThreadSafeQueue<int> tsq;
    int total = 0;

    // 消费者线程：按 FIFO 顺序消费，直到队列关闭且消费完所有残余任务
    std::thread consumer([&] {
        int val = 0;
        while (tsq.wait_pop(val)) {
            total += val;
        }
    });

    // 生产者线程：推入 1..100，然后优雅关闭
    std::thread producer([&] {
        for (int i = 1; i <= 100; ++i) {
            tsq.push(i);
        }
        tsq.close();
    });

    producer.join();
    consumer.join();

    assert(total == 5050);
    std::cout << "ThreadSafeQueue consumed sum = " << total << '\n';
    return 0;
}
```

---

## 五、实战高频避坑清单与现代 C++ 演进速查

### 5.1 使用 `std::queue` 最容易踩的 4 个高频坑

1. **取走 `front()` 引用后马上 `pop()` → 悬空引用 UB**：
   和 `std::stack::top()` 一样，`const auto& x = q.front(); q.pop();` 之后 `x` 指向已经被析构的内存！务必写成 **`auto x = std::move(q.front()); q.pop();`**。
2. **对空队列调用 `front()`、`back()` 或 `pop()`**：
   全部是未定义行为（绝不抛异常），操作前必须确认 **`!q.empty()`**。
3. **直接花括号初始化 `std::queue<int> q{1, 2, 3};` 编译报错**：
   `std::queue` 没有 `initializer_list` 构造函数，须写成 **`std::queue<int> q({1, 2, 3});`**（构造临时 `deque` 移交给 `queue`）。
4. **BFS 里在「出队时」才标记 `visited`**：
   同一层多个相邻节点会把同一个未出队的邻居**反复压入队列**，轻则超时（TLE）、重则把队列撑爆（MLE）。永远牢记：**入队那一刻立刻标记已访问！**

### 5.2 现代 C++（C++11 ~ C++23）对 `std::queue` 的演进速查

| 标准版本  | 新增特性                                            | 实用价值                                                                   |
| :-------- | :-------------------------------------------------- | :------------------------------------------------------------------------- |
| **C++11** | `emplace()`、`swap()`、移动构造、`uses_allocator`   | 支持队尾原地构造、$O(1)$ 交换与自定义配置器                                |
| **C++17** | CTAD 与 `emplace()` 返回底层 `reference`            | `std::queue q(lst);` 自动推导底层容器；`auto& x = q.emplace(...)`          |
| **C++20** | 三路比较 `<=>`                                      | 统一 6 个关系运算符的合成逻辑                                              |
| **C++23** | 迭代器区间构造、`std::from_range`、`push_range(rg)` | 支持直接 `std::queue<int> q(v.begin(), v.end());` 或批量 `q.push_range(v)` |

---

### 参考资料

- [cplusplus.com — `std::queue` Class Template Reference](https://cplusplus.com/reference/queue/queue/)
- [cplusplus.com — `std::queue::front` Reference](https://cplusplus.com/reference/queue/queue/front/)
- [cplusplus.com — `std::queue::back` Reference](https://cplusplus.com/reference/queue/queue/back/)
- [cplusplus.com — `std::queue::pop` Reference](https://cplusplus.com/reference/queue/queue/pop/)
