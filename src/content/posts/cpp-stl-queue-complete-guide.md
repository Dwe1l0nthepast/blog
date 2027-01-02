---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T11:59:30Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::queue 速查与实战手册：全量成员函数、底层容器契约、BFS 与线程安全队列"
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
description: 面向日常查阅与实战的 std::queue 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，逐类详解构造与底层容器契约（为何不能用 std::vector）、front/back/push/emplace/pop/swap 重载与返回值、无迭代器与清空技巧，并附 BFS 层序最短路与线程安全生产者-消费者队列两大实战模板。
---

```cpp
#include <queue>

template <class T, class Container = std::deque<T>>
class queue;
```

- **底层结构**：FIFO（先进先出）容器适配器，内部持有受保护成员 `Container c`，默认封装 [`std::deque<T>`](/blog/posts/cpp-stl-deque-complete-guide/)，可替换为 [`std::list<T>`](/blog/posts/cpp-stl-list-complete-guide/)（**不能**用 `std::vector`）。
- **核心复杂度**：队尾入队 `push`/`emplace` $O(1)$ · 队头出队 `pop` $O(1)$ · 访问首尾 `front`/`back` $O(1)$ · `size`/`empty` $O(1)$。
- **迭代器支持**：**刻意不提供任何迭代器**（无 `begin()` / `end()`），强制维护「队尾进、队头出」的队列契约。
- **一句话选型**：BFS 广度优先搜索、层序遍历、事件/任务缓冲队列的首选；若还需随机访问或从两端同时弹出，改用 [`std::deque`](/blog/posts/cpp-stl-deque-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::queue`](https://cplusplus.com/reference/queue/queue/)，列出全部成员函数、非成员函数与成员类型，便于随时速查。

| 分类         | 函数 / 语法                  | 底层转发调用              | 返回值                                      | 复杂度        | 一句话说明                                                |
| :----------- | :--------------------------- | :------------------------ | :------------------------------------------ | :------------ | :-------------------------------------------------------- |
| **构造赋值** | `queue(...)`                 | 构造 `c`                  | —                                           | $O(1)$/$O(n)$ | 默认 / 拷贝或移动底层容器 / 区间（C++23）/ 拷贝与移动构造 |
|              | `operator=`                  | `c = other.c`             | `queue&`                                    | $O(n)$/$O(1)$ | 拷贝 / 移动赋值                                           |
| **元素访问** | `q.front()`                  | `c.front()`               | `T&` / `const T&`                           | $O(1)$        | 访问**队头**（最早入队、下一个被弹出）元素，可原地修改    |
|              | `q.back()`                   | `c.back()`                | `T&` / `const T&`                           | $O(1)$        | 访问**队尾**（最新入队）元素，可原地修改                  |
| **容量查询** | `q.empty()`                  | `c.empty()`               | `bool`                                      | $O(1)$        | 判断队列是否为空（调用 `front`/`back`/`pop` 前必判）      |
|              | `q.size()`                   | `c.size()`                | `size_type`                                 | $O(1)$        | 返回队列当前元素个数                                      |
| **修改器**   | `q.push(val)`                | `c.push_back(val)`        | `void`                                      | $O(1)$        | 队尾入队已有对象（左值拷贝，右值移动）                    |
|              | `q.emplace(args...)`         | `c.emplace_back(args...)` | `void` / C++17 **`decltype(auto)`**（`T&`） | $O(1)$        | 在队尾原地构造元素（C++11），C++17 起返回新队尾引用       |
|              | `q.push_range(rg)`           | 批量尾插                  | `void`                                      | $O(k)$        | **C++23** 一次按序入队整个范围                            |
|              | `q.pop()`                    | `c.pop_front()`           | **`void`**                                  | $O(1)$        | 析构并弹出**队头**元素（**不返回值**；**空队列是 UB**）   |
|              | `q.swap(other)`              | `swap(c, other.c)`        | `void`                                      | $O(1)$        | 交换两队列底层容器（C++11，需底层容器类型一致）           |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=`  | 比较 `lhs.c` 与 `rhs.c`   | `bool`（C++20 `<=>`）                       | $O(n)$        | 按底层容器逐元素 / 字典序比较（从队头向队尾）             |
|              | `std::swap(a, b)`            | `a.swap(b)`               | `void`                                      | $O(1)$        | 非成员交换（C++11）                                       |
| **特化支持** | `std::uses_allocator<queue>` | —                         | `true_type`（底层支持时）                   | —             | 支持配置器透传（C++11）                                   |

> [!NOTE]
> **没有 `clear()`**：清空队列请用 **`q = {};`** 或 `std::queue<T>().swap(q);`（$O(1)$ 替换为空队列并归还底层块内存）。

---

## 二、构造方式与底层容器契约详解

### 2.1 底层容器 6 项契约与为何不能用 `std::vector`

`std::queue` 要求底层容器提供 **`empty()`、`size()`、`front()`、`back()`、`push_back()`、`pop_front()`** 六个成员函数：

| 底层容器选型                       | 是否合法？ | 核心原因与适用场景                                          |
| :--------------------------------- | :--------- | :---------------------------------------------------------- |
| **`std::queue<T, std::deque<T>>`** | ✅ 默认    | 头尾均 $O(1)$、比链表缓存友好、无节点双指针膨胀，通用首选   |
| **`std::queue<T, std::list<T>>`**  | ✅ 可选    | 单次入队/出队绝对 $O(1)$ 无中控数组扩容，适合极端尾延迟场景 |
| `std::queue<T, std::vector<T>>`    | ❌ 不行    | `vector` **没有 `pop_front()`**（头删是 $O(n)$ 搬迁）       |

> [!WARNING]
> **模板延迟实例化小坑**：写出 `std::queue<int, std::vector<int>> q; q.push(1);` 在编译期居然**不会立刻报错**！因为类模板成员函数只在被调用时才实例化——直到你写下 `q.pop();` 时编译器才会爆出 `vector has no member named 'pop_front'`。

### 2.2 全部构造重载

| 重载形式                  | 写法示例                                 | 说明                                             |
| :------------------------ | :--------------------------------------- | :----------------------------------------------- |
| 1. 默认构造               | `std::queue<int> q;`                     | 默认构造空 `std::deque<int>`                     |
| 2. 拷贝底层容器构造       | `std::queue<int> q(dq);`                 | `dq.front()` 为队头、`dq.back()` 为队尾          |
| 3. 移动底层容器构造       | `std::queue<int> q(std::move(dq));`      | $O(1)$ 零拷贝接管 `dq`                           |
| 4. CTAD 推导（C++17）     | `std::queue q(lst);`                     | 若 `lst` 为 `std::list<int>`，推导为 `list` 底层 |
| 5. 迭代器 / 范围（C++23） | `std::queue<int> q(v.begin(), v.end());` | 直接从任意迭代器区间或 `std::from_range` 构造    |

---

## 三、核心成员函数详解（`front` / `back` / `push` / `emplace` / `pop`）

### 3.1 `front()` 与 `back()`

- 与 `std::stack` 只有一个 `top()` 不同，`std::queue` 同时开放**队头 `front()`** 与 **队尾 `back()`** 两个读写引用入口；
- **两者在空队列上调用均为 UB**，调用前务必确认 `!q.empty()`；
- 当队列只有 1 个元素时，`&q.front() == &q.back()`。

### 3.2 `push()`、`emplace()` 与 `pop()`

- **`push(const T&)` / `push(T&&)`**：在队尾拷贝或移动插入已有对象；
- **`emplace(Args&&...)`**：在队尾原地构造元素；C++17 起返回新队尾引用 `T&`，可直接链式补填字段；
- **`pop()`**：析构并移除**队头**元素，返回 **`void`**（强异常安全理由与 [`std::stack::pop()`](/blog/posts/cpp-stl-stack-complete-guide/) 完全一致）。取走并出队的标准写法为 **`auto val = std::move(q.front()); q.pop();`**。

```cpp title="std::queue 全量常用成员函数速查示例"
#include <deque>
#include <iostream>
#include <list>
#include <queue>
#include <string>
#include <utility>

struct Task {
    int id;
    std::string name;
    Task(int i, std::string n) : id(i), name(std::move(n)) {}
};

int main() {
    // 1. 构造与 emplace（C++17 返回新队尾引用）
    std::queue<Task> q;
    q.push(Task{1, "init"});
    Task& back_ref = q.emplace(2, "fetch");
    back_ref.name += "_async";  // 原地修改刚入队的队尾

    // 2. front / back 读写与安全出队
    q.front().name = "bootstrap";
    std::cout << "size=" << q.size()
              << ", front=" << q.front().name
              << ", back=" << q.back().name << '\n';

    while (!q.empty()) {
        Task cur = std::move(q.front());  // 先移出再 pop，防悬空引用
        q.pop();
        std::cout << "run #" << cur.id << " " << cur.name << '\n';
    }

    // 3. 容器接管、切换 list 底层、比较与清空
    std::deque<int> d1{1, 2, 3}, d2{1, 2, 4};
    std::queue<int> qa(std::move(d1)), qb(std::move(d2));
    std::cout << "qa < qb: " << (qa < qb) << '\n';

    qa.swap(qb);
    qa = {};  // O(1) 清空

    std::queue<int, std::list<int>> ql;
    ql.push(42);
    std::cout << "ql.front=" << ql.front() << ", qa.empty=" << qa.empty() << '\n';
    return 0;
}
```

---

## 四、高频实战模板

### 4.1 模板一：BFS 按层扩展求网格最短路径

按层 BFS 的精髓是在每层开始时**先锁死 `const std::size_t level_size = q.size();`**，再循环处理恰好 `level_size` 个节点，这样无需在队列元素里额外存 `dist` 字段，逻辑清晰且零错层：

```cpp title="BFS 网格最短路径模板（锁死层宽 level_size）"
#include <array>
#include <iostream>
#include <queue>
#include <utility>
#include <vector>

int shortest_path(const std::vector<std::vector<int>>& grid) {
    const int rows = static_cast<int>(grid.size());
    const int cols = static_cast<int>(grid[0].size());
    if (grid[0][0] == 1 || grid[rows - 1][cols - 1] == 1) return -1;

    std::vector<std::vector<bool>> vis(rows, std::vector<bool>(cols, false));
    std::queue<std::pair<int, int>> q;
    q.emplace(0, 0);
    vis[0][0] = true;

    constexpr std::array<std::pair<int, int>, 4> dirs{{{1, 0}, {-1, 0}, {0, 1}, {0, -1}}};
    int steps = 0;

    while (!q.empty()) {
        const std::size_t level_size = q.size();  // 锁死当前层节点数
        for (std::size_t k = 0; k < level_size; ++k) {
            auto [r, c] = q.front();
            q.pop();
            if (r == rows - 1 && c == cols - 1) return steps;

            for (auto [dr, dc] : dirs) {
                int nr = r + dr, nc = c + dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols &&
                    grid[nr][nc] == 0 && !vis[nr][nc]) {
                    vis[nr][nc] = true;  // 务必在入队时标记访问，防止重复入队！
                    q.emplace(nr, nc);
                }
            }
        }
        ++steps;
    }
    return -1;
}

int main() {
    std::vector<std::vector<int>> grid{
        {0, 0, 1, 0},
        {1, 0, 0, 0},
        {0, 0, 1, 0},
        {0, 0, 0, 0},
    };
    std::cout << "shortest steps = " << shortest_path(grid) << '\n';  // 6
    return 0;
}
```

### 4.2 模板二：线程安全生产者-消费者队列（`mutex` + `condition_variable`）

`std::queue` 本身**不是线程安全的**。多线程场景下，注意经典的 **TOCTOU 竞态**：即使给 `empty()` 和 `pop()` 分别加锁，线程 A 看到 `!empty()` 后、调用 `pop()` 前，元素也可能被线程 B 抢走。正确设计是提供**原子化的阻塞 `wait_pop()`** 与**可优雅停机的 `close()`**：

```cpp title="可优雅关闭的线程安全任务队列模板"
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <optional>
#include <queue>
#include <thread>
#include <utility>

template <class T>
class ThreadSafeQueue {
public:
    bool push(T value) {
        {
            std::lock_guard<std::mutex> lk(mtx_);
            if (closed_) return false;
            q_.push(std::move(value));
        }
        cv_.notify_one();
        return true;
    }

    std::optional<T> wait_pop() {
        std::unique_lock<std::mutex> lk(mtx_);
        cv_.wait(lk, [this] { return closed_ || !q_.empty(); });
        if (q_.empty()) return std::nullopt;  // 已关闭且队列已排空
        T val = std::move(q_.front());
        q_.pop();
        return val;
    }

    void close() {
        {
            std::lock_guard<std::mutex> lk(mtx_);
            closed_ = true;
        }
        cv_.notify_all();
    }

private:
    std::mutex mtx_;
    std::condition_variable cv_;
    std::queue<T> q_;
    bool closed_ = false;
};

int main() {
    ThreadSafeQueue<int> tq;
    int sum = 0;

    std::thread consumer([&] {
        while (auto item = tq.wait_pop()) {
            sum += *item;
        }
    });

    for (int i = 1; i <= 10; ++i) tq.push(i);
    tq.close();
    consumer.join();

    std::cout << "consumed sum = " << sum << '\n';  // 55
    return 0;
}
```

---

## 五、高频避坑与现代 C++（C++17–23）速览

| 坑点 / 演进                    | 说明与正确做法                                                                                                   |
| :----------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| **空队列 `front()`/`pop()`**   | 直接 UB，务必先判 `!q.empty()`                                                                                   |
| **BFS 出队时才标 `visited`**   | 同一节点会被多个邻居重复压入队列导致指数级爆炸；**必须在 `push`/`emplace` 时标访问**                             |
| **`front()` 引用跨越 `pop()`** | `pop()` 后原队头已销毁；用 `auto v = std::move(q.front()); q.pop();`                                             |
| **试图把 `vector` 作底层容器** | 缺少 `pop_front()`，且直到调用 `q.pop()` 才触发编译报错                                                          |
| **头文件与 `priority_queue`**  | `std::queue` 与 [`std::priority_queue`](/blog/posts/cpp-stl-priority-queue-complete-guide/) 共用头文件 `<queue>` |
| **C++17 / C++23 改进**         | C++17 `emplace()` 返回 `T&` + CTAD；C++23 新增迭代器对/`from_range` 构造与 `push_range()`                        |

---

## 参考资料

1. [cplusplus.com — `std::queue` 官方参考文档](https://cplusplus.com/reference/queue/queue/)
2. [cplusplus.com — `std::queue::queue` 构造函数参考](https://cplusplus.com/reference/queue/queue/queue/)
3. [cplusplus.com — `std::queue::emplace` 参考](https://cplusplus.com/reference/queue/queue/emplace/)
4. 本专栏前序关联篇：[std::stack 速查手册](/blog/posts/cpp-stl-stack-complete-guide/)、[std::priority_queue 速查手册](/blog/posts/cpp-stl-priority-queue-complete-guide/)、[std::deque 速查手册](/blog/posts/cpp-stl-deque-complete-guide/)
