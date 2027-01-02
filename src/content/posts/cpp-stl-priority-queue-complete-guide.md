---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:00:00Z
title: "C++ STL std::priority_queue 完全教程：二叉堆底层原理、大小顶堆与自定义比较器、Top-K 与 Dijkstra 懒删除实战"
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
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，彻底讲透二叉堆容器适配器 std::priority_queue：从底层 vector + make_heap/push_heap/pop_heap 算法机制切入，一次厘清“为何 std::less 是大顶堆而 std::greater 是小顶堆”的比较器直觉，完整演示 4 种自定义排序写法、O(n) 建堆与只读 top() 限制，并通过 Top-K 与 Dijkstra 懒删除两大核心实战总结 move-only 陷阱与 STL 三大容器适配器终极对比。
---

继 [`std::stack`](/blog/posts/cpp-stl-stack-complete-guide/)（LIFO）和 [`std::queue`](/blog/posts/cpp-stl-queue-complete-guide/)（FIFO）之后，今天我们迎来 C++ STL 容器适配器三剑客的最后一位——定义在头文件 `<queue>` 中的 **`std::priority_queue`**（**优先队列**）。

对照 [cplusplus.com 的 `std::priority_queue` 参考文档](https://cplusplus.com/reference/queue/priority_queue/)，它的出队顺序不再取决于「谁先进来或谁后进来」，而是永远保证：**优先级最高的元素始终浮在堆顶（`top()`），随时可在 $O(1)$ 时间内查看，并在 $O(\log n)$ 时间内弹出或插入新元素**。

虽然它和 `stack` / `queue` 同属容器适配器，但细节上有 **4 处极为鲜明的差异**：

1. **默认底层容器是 `std::vector<T>`**（而不是 `std::deque<T>`）——因为二叉堆需要随机访问迭代器做父子节点下标换算，`vector` 的连续内存缓存效率最高；
2. **仅支持 `std::vector` 与 `std::deque`**（`std::list` 因缺乏随机访问迭代器而不可用）；
3. **`top()` 只能返回只读常量引用 `const_reference`**——禁止原地篡改堆顶元素以免静默破坏堆结构；
4. **不提供 `==` / `<` 关系运算符重载**——因为同一批元素对应的合法堆数组排布并不唯一。

先用一张总览表把 STL **三大容器适配器** 的核心差异一次钉牢：

| 对比维度         | [`std::stack`](/blog/posts/cpp-stl-stack-complete-guide/) | [`std::queue`](/blog/posts/cpp-stl-queue-complete-guide/) | **`std::priority_queue`**                  |
| :--------------- | :-------------------------------------------------------- | :-------------------------------------------------------- | :----------------------------------------- |
| **头文件**       | `<stack>`                                                 | `<queue>`                                                 | **`<queue>`**                              |
| **出队语义**     | LIFO（后进先出）                                          | FIFO（先进先出）                                          | **按优先级最高者出队（默认大顶堆）**       |
| **默认底层容器** | `std::deque<T>`                                           | `std::deque<T>`                                           | **`std::vector<T>`**                       |
| **可选底层容器** | `deque` / `vector` / `list`                               | `deque` / `list`                                          | **`vector` / `deque`（需随机访问迭代器）** |
| **访问入口**     | `top()`（可修改引用）                                     | `front()` / `back()`（可修改引用）                        | **`top()`（仅 `const` 只读引用！）**       |
| **`push`/`pop`** | $O(1)$ / $O(1)$                                           | $O(1)$ / $O(1)$                                           | **$O(\log n)$ / $O(\log n)$**              |
| **关系运算符**   | ✅ `==` `!=` `<` 等                                       | ✅ `==` `!=` `<` 等                                       | ❌ **不提供**                              |

## Table of contents

---

## 一、类模板声明、二叉堆底层原理与成员类型

### 1.1 类模板声明与三大模板参数

```cpp
#include <functional> // std::less, std::greater
#include <queue>      // std::priority_queue
#include <vector>     // std::vector

template <
    class T,
    class Container = std::vector<T>,
    class Compare = std::less<typename Container::value_type>
>
class priority_queue;
```

三个模板参数含义清晰：

1. **`T`（`value_type`）**：元素类型；
2. **`Container`（`container_type`）**：底层容器，默认 `std::vector<T>`，必须提供随机访问迭代器及 `empty()`、`size()`、`front()`、`push_back()`、`pop_back()` 5 个接口；
3. **`Compare`（C++17 别名 `value_compare`）**：二元严格弱序比较器，默认 **`std::less<T>`**（对应**大顶堆**）。

### 1.2 底层原理：`vector` 数组映射完全二叉树 + `<algorithm>` 堆算法

`std::priority_queue` 内部保存两个 `protected` 成员：`Container c` 和 `Compare comp`。它并没有自己写复杂的树指针，而是用 `std::vector` 紧凑地按层存放一棵 **完全二叉树（Binary Heap）**，并直接调用 `<algorithm>` 中的三大标准堆算法来维护堆序性质：

```text
逻辑上的大顶堆（每个父节点 >= 子节点）        底层 std::vector 连续存储（零指针开销）
             [90]  (下标 0)
            /    \                            下标:   0    1    2    3    4    5
         [70]    [80]  (1, 2)                 元素: [ 90 | 70 | 80 | 30 | 50 | 20 ]
        /    \   /
      [30] [50][20]  (3, 4, 5)                父节点: (i - 1) / 2
                                              左孩子: 2 * i + 1
                                              右孩子: 2 * i + 2
```

三大核心操作对应的标准库底层调用一目了然：

- **区间建堆 / 容器建堆**：调用 **`std::make_heap(c.begin(), c.end(), comp)`**，采用自底向上的 Floyd 建堆法，总时间复杂度严格为 **$O(n)$**（比逐个 `push` 的 $O(n \log n)$ 更快！）；
- **入堆 `push()` / `emplace()`**：先 `c.push_back(...)` / `c.emplace_back(...)` 放到数组末尾，再调 **`std::push_heap(c.begin(), c.end(), comp)`** 向上调整（上滤 Sift-Up），耗时 **$O(\log n)$**；
- **出堆 `pop()`**：先调 **`std::pop_heap(c.begin(), c.end(), comp)`**（把堆顶最大值换到末尾并把新堆顶向下调整下滤 Sift-Down），再调 `c.pop_back()` 销毁末尾元素，耗时 **$O(\log n)$**；
- **查看堆顶 `top()`**：直接返回 `c.front()`（只读常量引用），耗时 **$O(1)$**。

### 1.3 成员类型（Member Types）与 `uses_allocator`

| 成员类型          | 定义                           | 说明                                      |
| :---------------- | :----------------------------- | :---------------------------------------- |
| `value_type`      | `Container::value_type`（`T`） | 元素类型                                  |
| `container_type`  | `Container`                    | 底层容器类型（默认 `std::vector<T>`）     |
| `value_compare`   | `Compare`                      | C++17：比较器类型                         |
| `reference`       | `Container::reference`         | C++11：元素引用                           |
| `const_reference` | `Container::const_reference`   | C++11：只读元素引用（`top()` 的返回类型） |
| `size_type`       | `Container::size_type`         | 无符号整型（通常 `std::size_t`）          |

同样不提供迭代器与 `allocator_type`，并特化了 `std::uses_allocator<std::priority_queue<T, Container, Compare>, Alloc>`。

---

## 二、彻底搞懂比较器：为什么 `std::less` 是大顶堆、`std::greater` 是小顶堆？

这是初学者使用 `std::priority_queue` 时**最容易写反的头号痛点**！

对比一下最直观的心理模型：

- 在 `std::sort(v.begin(), v.end(), comp)` 里：`comp(a, b)` 返回 `true` 意味着「`a` 排在 `b` 前面」，所以 `std::less`（`a < b`）让最小值排在最前面（升序）；
- 在 `std::priority_queue` 里，`comp(a, b)` 依然表示「`a` 排在 `b` 前面（优先级更低）」，但 **优先队列每次弹出的永远是排在序列「最后面（优先级最高）」的那个元素**！

记住一句万能口诀，从此绝不写反：

> **把 `comp(a, b)` 读作「`a` 是否应该沉在 `b` 下面（`a` 优先级低于 `b`）」**：
>
> - `std::less<T>`（`a < b`）：小的沉在下面 → **大的浮在堆顶 → 大顶堆（默认）**；
> - `std::greater<T>`（`a > b`）：大的沉在下面 → **小的浮在堆顶 → 小顶堆**！

### 4 种常用比较器写法全景演示

```cpp title="大顶堆、小顶堆、O(n) 区间建堆与 4 种自定义比较器写法"
#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

struct Task {
    int priority; // 约定数值越大优先级越高
    std::string name;

    // 写法 2：直接为自定义结构体提供 operator<，配合默认 std::less<Task> 即可！
    bool operator<(const Task& other) const {
        return priority < other.priority; // priority 小的沉底 -> 大的在堆顶
    }
};

// 写法 3（工程最推荐）：独立仿函数比较器（零状态、易内联、支持多种排序规则）
struct MinPriorityCmp {
    bool operator()(const Task& a, const Task& b) const {
        return a.priority > b.priority; // priority 大的沉底 -> 数值最小的在堆顶
    }
};

int main() {
    // 1. 默认大顶堆 + O(n) 区间建堆（比循环 push 更快！）
    std::vector<int> raw{30, 100, 25, 40, 80};
    std::priority_queue<int> max_heap(raw.begin(), raw.end());
    std::cout << "max_heap.top() = " << max_heap.top() << '\n'; // 100

    // 2. 小顶堆：注意必须显式写出第 2 个模板参数 std::vector<int>！
    std::priority_queue<int, std::vector<int>, std::greater<int>> min_heap(
        raw.begin(), raw.end());
    std::cout << "min_heap.top() = " << min_heap.top() << '\n'; // 25

    // 3. 利用 Task::operator< 的默认大顶堆 + emplace 原地构造
    std::priority_queue<Task> task_max;
    task_max.emplace(1, "low_job");
    task_max.emplace(10, "urgent_job");
    task_max.emplace(5, "mid_job");
    std::cout << "highest task = " << task_max.top().name << '\n'; // urgent_job

    // 4. 仿函数比较器：按 priority 从小到大出堆
    std::priority_queue<Task, std::vector<Task>, MinPriorityCmp> task_min;
    task_min.emplace(10, "urgent_job");
    task_min.emplace(1, "low_job");
    std::cout << "lowest task = " << task_min.top().name << '\n'; // low_job

    // 5. Lambda 比较器：注意类型写 decltype(cmp)
    // （C++11/17 必须把 cmp 传给构造函数；C++20 无捕获 Lambda 可默认构造，传入也完全兼容）
    auto by_name_asc = [](const Task& a, const Task& b) {
        return a.name > b.name; // 字典序大的沉底 -> 字典序最小的在堆顶
    };
    std::priority_queue<Task, std::vector<Task>, decltype(by_name_asc)> by_name(
        by_name_asc);
    by_name.emplace(1, "zebra");
    by_name.emplace(2, "alpha");
    std::cout << "alphabetical first = " << by_name.top().name << '\n'; // alpha
    return 0;
}
```

> [!CAUTION]
> **严格弱序红线**：自定义比较器**绝对不能使用 `<=` 或 `>=`**！当两个元素相等时，`comp(x, x)` 必须返回 `false`。写错成 `<=` 在 Debug 模式下会直接触发断言崩溃，在 Release 模式下可能引发越界访问或死循环！

---

## 三、全量 API 速查表

`std::priority_queue` 的全部成员函数与非成员重载十分精简：

| 接口               | 时间复杂度           | 说明                                                                  |
| :----------------- | :------------------- | :-------------------------------------------------------------------- |
| `(constructor)`    | 区间/容器建堆 $O(n)$ | 默认空堆 / 传入比较器与已有容器 / 迭代器区间建堆 / 配置器重载         |
| `empty()`          | $O(1)$               | 判断堆是否为空                                                        |
| `size()`           | $O(1)$               | 返回堆中元素个数                                                      |
| `top()`            | $O(1)$               | 返回堆顶元素的 **`const` 只读引用**（**空堆调用是 UB**）              |
| `push(val)`        | $O(\log n)$          | 拷贝或移动入堆并 `push_heap` 上滤                                     |
| `emplace(args...)` | $O(\log n)$          | 原地构造入堆并上滤（**注意：即使 C++17+ 也返回 `void`**，防破坏堆序） |
| `pop()`            | $O(\log n)$          | `pop_heap` 下滤并销毁堆顶，返回 `void`（**空堆调用是 UB**）           |
| `swap(other)`      | $O(1)$               | 同时交换底层容器 `c` 与比较器 `comp`（与非成员 `std::swap` 等价）     |

> [!TIP]
> 为什么 `stack::emplace` 和 `queue::emplace` 在 C++17 起都返回了新元素引用，唯独 **`priority_queue::emplace` 依然返回 `void`**？原因和 `top()` 只返回 `const_reference` 一模一样——一旦把堆内元素的可变引用暴露出去，外部改动它的值就会神不知鬼不觉地破坏整棵堆的结构！

---

## 四、两大经典算法实战

### 4.1 海量数据流 Top-K：为什么求「最大的 $K$ 个」要用小顶堆？

假设有 1 亿个数流式到来，只需找出其中**最大的 $K$ 个**（比如 $K = 10$）：

- 如果用大顶堆存全部 $n$ 个数：内存 $O(n)$、时间 $O(n \log n)$，数据一多直接爆内存；
- **最优解**：只维护一个**大小不超过 $K$ 的小顶堆（Min-Heap）**！堆顶永远是当前 Top-K 里的「守门员（第 $K$ 大）」。每来一个新数，只要比守门员大（或者先入堆再把超出的堆顶踢掉），就把门槛抬高——总时间仅 **$O(n \log k)$**，内存仅 **$O(k)$**！

```cpp title="std::priority_queue 实战 1：小顶堆 O(n log k) 求解 Top-K"
#include <algorithm>
#include <cassert>
#include <functional>
#include <iostream>
#include <queue>
#include <vector>

std::vector<int> top_k_largest(const std::vector<int>& nums, std::size_t k) {
    if (k == 0) return {};
    // 维护大小为 k 的小顶堆：堆顶是当前入选的 k 个数里最小的那个「门槛值」
    std::priority_queue<int, std::vector<int>, std::greater<int>> min_heap;

    for (int x : nums) {
        if (min_heap.size() < k) {
            min_heap.push(x);
        } else if (x > min_heap.top()) {
            min_heap.pop();
            min_heap.push(x);
        }
    }

    std::vector<int> res;
    res.reserve(min_heap.size());
    while (!min_heap.empty()) {
        res.push_back(min_heap.top());
        min_heap.pop();
    }
    std::reverse(res.begin(), res.end()); // 转为从大到小输出
    return res;
}

int main() {
    std::vector<int> data{12, 3, 55, 7, 19, 100, 42, 8, 91};
    auto top3 = top_k_largest(data, 3);
    std::vector<int> expected{100, 91, 55};
    assert(top3 == expected);

    std::cout << "Top-3: ";
    for (int x : top3) std::cout << x << ' ';
    std::cout << '\n';
    return 0;
}
```

### 4.2 带权图最短路径：Dijkstra 算法 + 懒删除（Lazy Deletion）

`std::priority_queue` 的一个经典局限是：**不支持 `decrease-key`（不支持按节点定位并原地降低它在堆里的优先级）**。

在写 **Dijkstra 单源最短路径** 时，标准 C++ 工程与竞赛界的惯用优雅解法叫 **懒删除（Lazy Deletion）**：每当发现到达节点 `v` 的更短路径时，**不去找旧记录修改，而是直接把新的 `{new_dist, v}` 压入小顶堆**；等以后从堆顶弹出 `{d, u}` 时，先加一句 **`if (d > dist[u]) continue;`** 顺手把过期的旧记录丢掉即可！

```cpp title="std::priority_queue 实战 2：Dijkstra 最短路（小顶堆 + 懒删除）"
#include <cassert>
#include <functional>
#include <iostream>
#include <limits>
#include <queue>
#include <utility>
#include <vector>

struct Edge {
    int to;
    int weight;
};

std::vector<int> dijkstra(int n, const std::vector<std::vector<Edge>>& graph, int src) {
    constexpr int INF = std::numeric_limits<int>::max();
    std::vector<int> dist(n, INF);

    // 小顶堆存 {当前距离, 节点编号}，pair 默认按 first 再按 second 字典序比较
    using State = std::pair<int, int>;
    std::priority_queue<State, std::vector<State>, std::greater<State>> pq;

    dist[src] = 0;
    pq.emplace(0, src);

    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();

        // ✅ 懒删除核心：若弹出的距离已过时（比当前已知最短路还大），直接跳过！
        if (d > dist[u]) continue;

        for (const auto& [v, w] : graph[u]) {
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                pq.emplace(dist[v], v);
            }
        }
    }
    return dist;
}

int main() {
    // 4 个节点 (0..3) 的有向带权图
    std::vector<std::vector<Edge>> graph(4);
    graph[0] = {{1, 4}, {2, 1}};
    graph[2] = {{1, 2}, {3, 5}};
    graph[1] = {{3, 1}};

    auto dist = dijkstra(4, graph, 0);
    // 0->0: 0, 0->2: 1, 0->2->1: 3, 0->2->1->3: 4
    std::vector<int> expected{0, 3, 1, 4};
    assert(dist == expected);

    std::cout << "Dijkstra dists from 0: ";
    for (int d : dist) std::cout << d << ' ';
    std::cout << '\n';
    return 0;
}
```

---

## 五、实战高频避坑清单与现代 C++ 演进速查

### 5.1 使用 `std::priority_queue` 最容易踩的 4 个高频坑

1. **试图把只可移动对象（如 `std::unique_ptr`）从 `top()` 移出导致编译失败**：
   因为 `pq.top()` 返回的是 `const std::unique_ptr<T>&`，写成 `auto p = std::move(pq.top());` 实际得到的是 `const std::unique_ptr<T>&&`，无法调用移动构造！
   - **解法**：改存 `std::shared_ptr<T>`，或者需要零开销存 `unique_ptr` 时，直接用 `std::vector<std::unique_ptr<T>>` 配合 `<algorithm>` 的 `std::push_heap` / `std::pop_heap`（`pop_heap` 会把堆顶安全移到 `vec.back()`，此时你拿到的是非 `const` 引用，可直接 `std::move(vec.back())` 后再 `vec.pop_back()`！）。
2. **自定义小顶堆时忘了写第二个模板参数 `std::vector<T>`**：
   `std::priority_queue<int, std::greater<int>>` 是**错的**！第二个参数是底层容器类型，必须写全 **`std::priority_queue<int, std::vector<int>, std::greater<int>>`**。
3. **已有数组却用 `for` 循环逐个 `push` 建堆，白白多花时间**：
   如果初始数据已经放在 `vec` 里，优先使用 **`std::priority_queue<int> pq(vec.begin(), vec.end());`**（或 `std::priority_queue<int> pq(std::less<int>{}, std::move(vec));` 甚至连拷贝数组都省了！），底层调用 $O(n)$ `std::make_heap` 一次成堆。
4. **需要频繁按值删除任意元素或同时查询最大/最小值**：
   `std::priority_queue` 只暴露堆顶极值；若需要频繁删除堆内任意元素或同时访问最大与最小值，直接换用平衡红黑树容器 **`std::set` / `std::multiset`**（`*s.begin()` 最小、`*s.rbegin()` 最大、任意位置删改均为 $O(\log n)$）会顺手得多。

### 5.2 现代 C++（C++11 ~ C++23）对 `std::priority_queue` 的演进速查

| 标准版本  | 新增特性                                          | 实用价值                                                                             |
| :-------- | :------------------------------------------------ | :----------------------------------------------------------------------------------- |
| **C++11** | `emplace()`、`swap()`、移动构造、`uses_allocator` | 支持原地构造与 $O(1)$ 交换底层堆和比较器                                             |
| **C++17** | CTAD、`value_compare` 成员类型                    | 可从迭代器区间或已有容器直接推导 `T` 与底层 `Container`                              |
| **C++20** | 无捕获 Lambda 支持默认构造                        | `std::priority_queue<T, std::vector<T>, decltype(cmp)> pq;` 无需再往构造函数传 `cmp` |
| **C++23** | `std::from_range` 构造与 `push_range(rg)`         | 直接用 Ranges 视图批量建堆或压入一批元素                                             |

---

### 参考资料

- [cplusplus.com — `std::priority_queue` Class Template Reference](https://cplusplus.com/reference/queue/priority_queue/)
- [cplusplus.com — `std::priority_queue::priority_queue` Constructor Reference](https://cplusplus.com/reference/queue/priority_queue/priority_queue/)
- [cplusplus.com — `std::priority_queue::push` Reference](https://cplusplus.com/reference/queue/priority_queue/push/)
- [cplusplus.com — `std::priority_queue::pop` Reference](https://cplusplus.com/reference/queue/priority_queue/pop/)
