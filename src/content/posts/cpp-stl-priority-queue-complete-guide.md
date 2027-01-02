---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:00:00Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::priority_queue 速查与实战手册：全量成员函数、大小顶堆比较器、O(n) 建堆与懒删除"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 优先队列
  - 堆
  - 现代 C++
series:
  name: C++
  group: STL 容器适配器
  groupOrder: 4
  order: 3
description: 面向日常查阅与实战的 std::priority_queue 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，逐类详解 O(n) 区间建堆与构造重载、为何 std::less 是大顶堆而 std::greater 是小顶堆、4 种自定义比较器写法、top()/push()/emplace()/pop() 细节与 move-only 陷阱，并附 Top-K 与 Dijkstra 懒删除两大实战模板。
---

```cpp
#include <queue>

template <
    class T,
    class Container = std::vector<T>,
    class Compare   = std::less<typename Container::value_type>
>
class priority_queue;
```

- **底层结构**：基于 **二叉堆**（Binary Heap）的容器适配器，默认封装 [`std::vector<T>`](/blog/posts/cpp-stl-vector-complete-guide/)（也可换 [`std::deque<T>`](/blog/posts/cpp-stl-deque-complete-guide/)，不可用 `std::list`），内部用 `std::make_heap` / `std::push_heap` / `std::pop_heap` 维护堆序。
- **核心复杂度**：取堆顶 `top` $O(1)$ · 入堆 `push`/`emplace` $O(\log n)$ · 出堆 `pop` $O(\log n)$ · **区间/容器构造建堆 $O(n)$**。
- **迭代器与比较**：无迭代器、无 `==`/`<` 关系运算符；**`top()` 仅返回 `const T&`**（禁止原地改值破坏堆性质）。
- **一句话选型**：只需持续取「当前最大/最小值」（Top-K、多路归并、Dijkstra 最短路、定时任务调度）时首选；若需遍历全部有序元素或按值删除任意元素，改用 [`std::multiset`](/blog/posts/cpp-stl-multiset-complete-guide/)。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::priority_queue`](https://cplusplus.com/reference/queue/priority_queue/)，列出全部成员函数、非成员函数与 STL 容器适配器对比。

| 分类         | 函数 / 语法                  | 底层堆算法转发                        | 返回值            | 复杂度          | 一句话说明                                                    |
| :----------- | :--------------------------- | :------------------------------------ | :---------------- | :-------------- | :------------------------------------------------------------ |
| **构造赋值** | `priority_queue(...)`        | 构造 `c` + `std::make_heap`           | —                 | $O(1)$/$O(n)$   | 默认 / 自定义比较器 / 接管容器 $O(n)$ 建堆 / 区间 $O(n)$ 建堆 |
|              | `operator=`                  | `c = other.c; comp = other.comp;`     | `priority_queue&` | $O(n)$/$O(1)$   | 拷贝 / 移动赋值                                               |
| **元素访问** | `pq.top()`                   | `c.front()`                           | **`const T&`**    | $O(1)$          | **只读**返回堆顶（优先级最高）元素；**空堆调用是 UB**         |
| **容量查询** | `pq.empty()`                 | `c.empty()`                           | `bool`            | $O(1)$          | 判断是否为空                                                  |
|              | `pq.size()`                  | `c.size()`                            | `size_type`       | $O(1)$          | 返回元素个数                                                  |
| **修改器**   | `pq.push(val)`               | `c.push_back(val); push_heap(...)`    | `void`            | $O(\log n)$     | 拷贝/移动插入元素并上滤维护堆序                               |
|              | `pq.emplace(args...)`        | `c.emplace_back(...); push_heap(...)` | **`void`**        | $O(\log n)$     | 原地构造后上滤（**注意：C++17 也返回 `void`，不返回引用！**） |
|              | `pq.push_range(rg)`          | 批量追加 + `make_heap` / `push_heap`  | `void`            | $O(k + \log n)$ | **C++23** 批量入堆                                            |
|              | `pq.pop()`                   | `pop_heap(...); c.pop_back();`        | **`void`**        | $O(\log n)$     | 将堆顶换至末尾弹出并下滤修复堆（不返回值；**空堆是 UB**）     |
|              | `pq.swap(other)`             | `swap(c, other.c); swap(comp, ...)`   | `void`            | $O(1)$          | 交换两优先队列（C++11，需 `T`/`Container`/`Compare` 全一致）  |
| **非成员**   | `std::swap(a, b)`            | `a.swap(b)`                           | `void`            | $O(1)$          | 非成员交换（C++11）                                           |
|              | **关系运算符 `==` / `<` 等** | **❌ 刻意不提供**                     | —                 | —               | 同一批元素可有多种合法堆排布，逐元素比较无语义                |

> [!NOTE]
> **为何 `priority_queue::emplace()` 在 C++17 仍返回 `void`？** 因为 `push_heap` 会把刚构造的新元素上滤到堆中任意位置，它不再固定停在尾部，也就不应返回指向堆内部的可修改引用（修改会破坏堆序）。

---

## 二、大小顶堆与 4 种自定义比较器速查

### 2.1 一句话记住「为什么 `std::less` 是大顶堆」

`Compare(a, b)` 的含义是：**「`a` 的优先级是否低于 `b`（`a` 应排在 `b` 下面）」**。

- 默认 `std::less<T>`：`a < b` 为 `true` → 较大的 `b` 优先级更高 → **大顶堆（Max-Heap）**；
- 传 `std::greater<T>`：`a > b` 为 `true` → 较小的 `b` 优先级更高 → **小顶堆（Min-Heap）**。

> [!TIP]
> **防写反口诀**：想让 **小的浮在堆顶**，比较器写 **`a > b`**（`std::greater`）；想让 **大的浮在堆顶**，比较器写 **`a < b`**（`std::less`）——正好与 `std::sort` 的直觉**相反**！

### 2.2 四种自定义比较器写法速查

| 写法                     | 适用场景                         | 模板实参写法                                                                              |
| :----------------------- | :------------------------------- | :---------------------------------------------------------------------------------------- |
| 1. `std::greater<T>`     | 内置类型 / `std::pair` 小顶堆    | `std::priority_queue<int, std::vector<int>, std::greater<int>> pq;`                       |
| 2. 重载 `operator<`      | 结构体有唯一自然优先级           | 在 `struct` 内写 `bool operator<(const S& rhs) const`                                     |
| 3. 函数对象 `struct Cmp` | **工程最推荐**（零开销、易复用） | `std::priority_queue<Task, std::vector<Task>, TaskCmp> pq;`                               |
| 4. Lambda + `decltype`   | 局部临时自定义 / 捕获外部状态    | `auto cmp = [](...){...}; std::priority_queue<T, std::vector<T>, decltype(cmp)> pq(cmp);` |

```cpp title="大顶堆、小顶堆、结构体仿函数与 Lambda 比较器全示例"
#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

struct Job {
    int priority;  // 数值越小越紧急
    int seq;
    std::string name;
};

// 写法 3：推荐的独立仿函数（让 priority 小的浮到堆顶）
struct JobUrgentFirst {
    bool operator()(const Job& a, const Job& b) const noexcept {
        if (a.priority != b.priority) return a.priority > b.priority;  // 小的优先
        return a.seq > b.seq;                                          // 同优先级先来先出
    }
};

int main() {
    // 1. 默认大顶堆
    std::priority_queue<int> max_hp;
    for (int x : {3, 1, 5, 2}) max_hp.push(x);

    // 2. 标准小顶堆（注意：第 2 参数 Container 不可省略！）
    std::priority_queue<int, std::vector<int>, std::greater<int>> min_hp;
    for (int x : {3, 1, 5, 2}) min_hp.push(x);

    // 3. 仿函数比较器
    std::priority_queue<Job, std::vector<Job>, JobUrgentFirst> jobs;
    jobs.emplace(2, 1, "log");
    jobs.emplace(1, 2, "alert");
    jobs.emplace(1, 1, "panic");

    // 4. Lambda 比较器（带捕获时必须把 cmp 传给构造函数）
    std::vector<int> weight{50, 10, 30};
    auto by_weight_min = [&weight](int i, int j) { return weight[i] > weight[j]; };
    std::priority_queue<int, std::vector<int>, decltype(by_weight_min)> idx_pq(by_weight_min);
    idx_pq.push(0); idx_pq.push(1); idx_pq.push(2);

    std::cout << "max=" << max_hp.top() << ", min=" << min_hp.top()
              << ", first_job=" << jobs.top().name
              << ", min_weight_idx=" << idx_pq.top() << '\n';
    return 0;
}
```

---

## 三、构造重载与 $O(n)$ 建堆 vs $O(n \log n)$ 逐个插入

### 3.1 全部构造重载速查

| 重载形式                   | 写法示例                                                    | 复杂度         | 说明                                                    |
| :------------------------- | :---------------------------------------------------------- | :------------- | :------------------------------------------------------ |
| 1. 默认 / 传比较器         | `priority_queue<...> pq;` / `pq(cmp);`                      | $O(1)$         | 空堆；Lambda 无默认构造（C++20 前）或有捕获时必传 `cmp` |
| 2. 拷贝 / 移动底层容器构造 | `priority_queue<int> pq(std::less<int>{}, std::move(vec));` | **$O(n)$**     | 零拷贝接管 `vec` 并原地执行 `std::make_heap`            |
| 3. 迭代器区间构造          | `priority_queue<int> pq(vec.begin(), vec.end());`           | **$O(n)$**     | 拷贝区间后一次 `std::make_heap`（比循环 `push` 快！）   |
| 4. 区间 + 比较器 + 容器    | `priority_queue<int> pq(f, l, cmp, std::move(init_vec));`   | **$O(n + m)$** | 先追加区间到 `init_vec` 再整体建堆                      |
| 5. C++23 范围构造          | `priority_queue<int> pq(std::from_range, vec);`             | **$O(n)$**     | 配合 `<ranges>` 一次建堆                                |

> [!TIP]
> **已有全量数据时，永远优先用「区间构造」或「`std::move(vec)` 构造」**：Floyd 自底向上 `make_heap` 仅需线性 **$O(n)$** 时间且免去多次 `vector` 扩容；而循环 `push()` $n$ 次不仅慢到 $O(n \log n)$，还可能触发多次扩容搬迁。同样可用 `vec.reserve(N)` + `std::move(vec)` 给 `priority_queue` 预留容量。

---

## 四、`top()` 只读限制与 Move-Only（`unique_ptr`）陷阱

因为 `priority_queue::top()` **只有 `const_reference top() const` 重载**：

1. **禁止原地修改**：防止调用者修改元素的优先级字段却未触发重新调整，导致堆结构静默损坏；
2. **`std::unique_ptr` 等只移类型无法直接移出**：`auto p = std::move(pq.top());` 对 `const std::unique_ptr<T>&` 会退化为调用拷贝构造，**直接编译失败**！
   - 若确实要存放只移资源：推荐在外面用 `std::vector<std::unique_ptr<T>>` 直接手动调 `std::push_heap` / `std::pop_heap`（或用 `std::shared_ptr` / 下标索引代替）。

---

## 五、底层二叉堆模型与三大容器适配器总览

### 5.1 二叉堆数组下标映射

在 0-indexed 的 `std::vector<T> c` 中，任意下标 `i` 满足：

- 父节点：`(i - 1) / 2`（`i > 0`）
- 左孩子：`2 * i + 1`，右孩子：`2 * i + 2`
- 堆顶永远在 **`c[0]`**（`c.front()`），因此无需任何节点指针，CPU 缓存命中率远超链式堆。

### 5.2 STL 三大容器适配器横向速查

| 对比维度       | [`std::stack`](/blog/posts/cpp-stl-stack-complete-guide/) | [`std::queue`](/blog/posts/cpp-stl-queue-complete-guide/) | **`std::priority_queue`**        |
| :------------- | :-------------------------------------------------------- | :-------------------------------------------------------- | :------------------------------- |
| 头文件         | `<stack>`                                                 | `<queue>`                                                 | `<queue>`                        |
| 调度策略       | LIFO（后进先出）                                          | FIFO（先进先出）                                          | 按优先级（默认最大先出）         |
| 默认底层容器   | `std::deque<T>`                                           | `std::deque<T>`                                           | **`std::vector<T>`**             |
| 允许的底层容器 | `deque` / `vector` / `list`                               | `deque` / `list`                                          | **`vector` / `deque`**           |
| 元素访问入口   | `top()`（可改）                                           | `front()`、`back()`（可改）                               | **`top()`（仅只读 `const T&`）** |
| `push`/`pop`   | $O(1)$ / $O(1)$                                           | $O(1)$ / $O(1)$                                           | **$O(\log n)$ / $O(\log n)$**    |
| 关系运算符     | ✅ 支持                                                   | ✅ 支持                                                   | **❌ 不提供**                    |

---

## 六、高频实战模板

### 6.1 模板一：海量数据 Top-K（维护大小为 $k$ 的小顶堆）

求 $n$ 个数中最大的 $k$ 个：维护容量上限为 $k$ 的**小顶堆**（堆顶是前 $k$ 大的“守门员”），时间复杂度 **$O(n \log k)$**、空间仅 **$O(k)$**：

```cpp title="Top-K 最大 k 个元素（小顶堆 O(n log k)）"
#include <algorithm>
#include <functional>
#include <iostream>
#include <queue>
#include <vector>

std::vector<int> top_k_largest(const std::vector<int>& nums, std::size_t k) {
    if (k == 0) return {};
    std::priority_queue<int, std::vector<int>, std::greater<int>> min_hp;
    for (int x : nums) {
        if (min_hp.size() < k) {
            min_hp.push(x);
        } else if (x > min_hp.top()) {
            min_hp.pop();
            min_hp.push(x);
        }
    }
    std::vector<int> res;
    res.reserve(min_hp.size());
    while (!min_hp.empty()) {
        res.push_back(min_hp.top());
        min_hp.pop();
    }
    std::reverse(res.begin(), res.end());  // 降序输出
    return res;
}

int main() {
    auto top3 = top_k_largest({12, 5, 99, 34, 87, 23, 61}, 3);
    for (int x : top3) std::cout << x << ' ';  // 99 87 61
    std::cout << '\n';
    return 0;
}
```

### 6.2 模板二：Dijkstra 最短路（懒删除模式应对“无 decrease-key”）

`std::priority_queue` 不支持原地修改任意节点优先级（`decrease-key`）。工程与竞赛的标准解法是**懒删除（Lazy Deletion）**：发现更短路径时直接把新 `(dist, u)` 再次入堆，出堆时若 `d > dist[u]` 说明是过期旧条目，直接 `continue` 丢弃：

```cpp title="Dijkstra 堆优化模板（小顶堆 + 懒删除）"
#include <functional>
#include <iostream>
#include <limits>
#include <queue>
#include <utility>
#include <vector>

std::vector<long long> dijkstra(
    int n, int src, const std::vector<std::vector<std::pair<int, int>>>& adj) {
    constexpr long long INF = std::numeric_limits<long long>::max();
    std::vector<long long> dist(n, INF);
    using State = std::pair<long long, int>;  // {距离, 节点}
    std::priority_queue<State, std::vector<State>, std::greater<State>> pq;

    dist[src] = 0;
    pq.emplace(0, src);

    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (d > dist[u]) continue;  // 懒删除：跳过已过期条目

        for (auto [v, w] : adj[u]) {
            if (d + w < dist[v]) {
                dist[v] = d + w;
                pq.emplace(dist[v], v);
            }
        }
    }
    return dist;
}

int main() {
    // 0 -> 1 (4), 0 -> 2 (1), 2 -> 1 (2), 1 -> 3 (1), 2 -> 3 (5)
    std::vector<std::vector<std::pair<int, int>>> adj(4);
    adj[0] = {{1, 4}, {2, 1}};
    adj[2] = {{1, 2}, {3, 5}};
    adj[1] = {{3, 1}};

    auto dist = dijkstra(4, 0, adj);
    for (int i = 0; i < 4; ++i) std::cout << "dist[" << i << "]=" << dist[i] << ' ';
    std::cout << '\n';  // 0 3 1 4
    return 0;
}
```

---

## 七、高频避坑与现代 C++（C++17–23）速览

| 坑点 / 演进                 | 说明与正确做法                                                                    |
| :-------------------------- | :-------------------------------------------------------------------------------- |
| **比较器方向写反**          | `Compare(a, b)` 为 `true` 表示 `a` 沉底、`b` 浮顶（与 `std::sort` 正好相反）      |
| **漏写第 2 模板参数**       | 写小顶堆必须写全 3 参：`priority_queue<int, std::vector<int>, std::greater<int>>` |
| **违反严格弱序（SWO）**     | 比较器用 `>=` 或 `<=` 会在同元素比较时返回 `true`，触发堆越界 UB，**严禁带等号**  |
| **清空堆**                  | 无 `clear()`，请用 `pq = {};` 或 `decltype(pq)().swap(pq);`                       |
| **尝试删任意元素 / 改堆顶** | 无法直接删除非堆顶元素；用**懒删除**（配套哈希表/状态数组）或改用 `std::multiset` |
| **C++23 改进**              | 新增 `std::from_range` 线性建堆构造与 `push_range(rg)` 批量入堆                   |

---

## 参考资料

1. [cplusplus.com — `std::priority_queue` 官方参考文档](https://cplusplus.com/reference/queue/priority_queue/)
2. [cplusplus.com — `std::priority_queue::priority_queue` 构造参考](https://cplusplus.com/reference/queue/priority_queue/priority_queue/)
3. [cplusplus.com — `std::make_heap` 算法参考](https://cplusplus.com/reference/algorithm/make_heap/)
4. 本专栏前序关联篇：[std::stack 速查手册](/blog/posts/cpp-stl-stack-complete-guide/)、[std::queue 速查手册](/blog/posts/cpp-stl-queue-complete-guide/)、[std::multiset 速查手册](/blog/posts/cpp-stl-multiset-complete-guide/)
