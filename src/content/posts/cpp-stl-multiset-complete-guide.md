---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:04:30Z
title: "C++ STL std::multiset 完全教程：允许重复键的红黑树、erase 删单与全删陷阱、equal_range 与滑动窗口中位数实战"
featured: false
draft: false
tags:
  - C++
  - STL
  - 数据结构
  - 红黑树
  - 关联容器
  - 现代 C++
series:
  name: C++
  group: STL 有序关联容器
  groupOrder: 5
  order: 2
description: 结合 cplusplus.com 官方参考文档与现代 C++（C++11~C++23）工程实践，讲透允许重复键的有序关联容器 std::multiset：精准对标 std::set 拆解 5 处极易踩雷的接口与复杂度差异（insert 直接返 iterator、erase(key) 全删 vs erase(it) 单删、count 的 O(log n + m) 陷阱、equal_range 全量遍历、C++17 extract/merge 行为差异），并用双 multiset 滑动窗口中位数实战与 map 计数表选型对比收尾。
---

在上一篇 [`std::set` 完全教程](/blog/posts/cpp-stl-set-complete-guide/) 中，我们见识了基于红黑树的有序唯一集合。但现实工程和算法题里，数据经常**允许重复**——例如成绩榜单里多个学生同分、定时任务里多个事件在同一毫秒到期、数据流窗口里出现重复数值——这时同一头文件 `<set>` 中的孪生兄弟 **`std::multiset`**（**有序多重集合**）就派上用场了。

对照 [cplusplus.com 的 `std::multiset` 参考文档](https://cplusplus.com/reference/set/multiset/)，它的底层同样是 **红黑树**（见 [红黑树深度剖析](/blog/posts/deep-dive-red-black-tree/)），元素同样按 `Compare` 严格有序、存入后同样只读（`const`）。它与 `std::set` 唯一的本质区别就是：**允许多个等价键（Multiple equivalent keys）同时存在**。

可千万别以为「只是多了重复键，用法和 `std::set` 完全一样」！正是这个看似微小的放开，带来了 **5 处极其关键的接口返回值、语义与复杂度差异**，新手几乎百发百中踩雷：

| 差异维度                 | [`std::set<T>`](/blog/posts/cpp-stl-set-complete-guide/) | **`std::multiset<T>`**                                      | `std::map<T, size_t>`（有序计数表） |
| :----------------------- | :------------------------------------------------------- | :---------------------------------------------------------- | :---------------------------------- |
| **等价元素唯一性**       | 严格唯一                                                 | **允许任意多个等价元素共存**                                | 键唯一，用 `value` 计重复次数       |
| **`insert(val)` 返回值** | `std::pair<iterator, bool>`                              | **直接返回 `iterator`**（插入永远成功！）                   | `pair<iterator, bool>`              |
| **`erase(key)` 语义**    | 最多删 1 个（返回 0 或 1）                               | **删光所有等价元素！**（只删 1 个必须传迭代器 `erase(it)`） | 直接删整条计数记录                  |
| **`count(key)` 复杂度**  | $O(\log n)$（返回 0 或 1）                               | **$O(\log n + m)$**（$m$ 为匹配个数，切忌用来判存在！）     | $O(\log n)$（直接查 `mp[k]`）       |
| **`find(key)` 定位**     | 唯一匹配节点                                             | **任意一个**匹配节点（需首个请用 `lower_bound`）            | 唯一键节点                          |
| **高重复度内存占用**     | —                                                        | 每个重复值单独占 1 个红黑树节点（约 32B/个）                | **极省内存**（同值共享 1 个节点）   |

## Table of contents

---

## 一、类模板声明、红黑树重复键布局与 C++11 插入顺序保证

### 1.1 类模板声明与模板参数

包含头文件 `<set>` 即可使用：

```cpp
#include <functional>
#include <set>

template <
    class T,                        // key_type / value_type
    class Compare = std::less<T>,   // key_compare / value_compare
    class Alloc = std::allocator<T> // allocator_type
>
class multiset;
```

- 与 `std::set` 共享完全相同的 15 个成员类型（加 C++17 的 `node_type`）；
- 所有迭代器（`iterator`、`const_iterator`）依然是**指向 `const T` 的双向迭代器**，不可通过 `*it = new_val` 原地修改键值；
- 同样依靠 `Compare` 的等价关系（`!comp(a, b) && !comp(b, a)`）判断元素是否等价，而不是 `operator==`。

### 1.2 C++11 隐藏保证：等价元素保持插入先后顺序

在红黑树中序遍历序列里，所有等价元素必然紧挨着排在一起。从 **C++11** 起，标准明确保证：

- 不带 hint 的 `ms.insert(val)` / `ms.emplace(...)` 会将新元素插入到**所有已存在等价元素的末尾（即 `upper_bound` 位置）**；
- 这意味着如果结构体里除了排序键还有附带信息（例如按 `priority` 排序的任务结构体），**相同优先级的任务会天然保持先来先服务（FIFO）的相对顺序**！

---

## 二、全量 API 速查与最致命陷阱：`erase(key)` vs `erase(it)`

### 2.1 核心接口与复杂度速查

| 分类   | 成员函数                                          | 时间复杂度                     | 与 `std::set` 的关键区别 / 说明                                    |
| :----- | :------------------------------------------------ | :----------------------------- | :----------------------------------------------------------------- |
| 构造   | `(constructor)` / `operator=`                     | $O(n \log n)$                  | 保留全部重复元素（支持 C++17 CTAD）                                |
| 迭代器 | `begin`/`end`、`rbegin`/`rend`、`c*`（8 个）      | $O(1)$                         | 双向只读迭代器；`*begin()` 最小，`*rbegin()` 最大                  |
| 容量   | `empty()`、`size()`、`max_size()`                 | $O(1)$                         | `size()` 包含所有重复元素的总个数                                  |
| 修改   | `insert(val)` / `emplace(args...)`                | $O(\log n)$                    | **直接返回 `iterator`**（非 `pair`）                               |
| 修改   | `insert(hint, val)` / `emplace_hint(...)`         | 命中提示摊还 $O(1)$            | C++11：紧插在 `hint` 前面时摊还 $O(1)$                             |
| 修改   | `erase(pos)` / `erase(first, last)`               | 摊还 $O(1)$ / $O(k + \log n)$  | **单删一个副本必须用 `erase(pos)`**，返回后继有效迭代器            |
| 修改   | **`erase(key)`**                                  | **$O(\log n + m)$**            | **删除全部 $m$ 个等价元素**，返回删除总数                          |
| 修改   | `extract(key / pos)` / `merge(other)`（C++17）    | $O(\log n)$ / $O(m \log(n+m))$ | **`extract(key)` 只抽离 1 个节点**；`merge` 转移全部节点（含重复） |
| 查询   | `find(key)` / `contains(key)`（C++20）            | $O(\log n)$                    | `find` 返回任意一个匹配迭代器；判存在首选 `contains`               |
| 查询   | `count(key)`                                      | **$O(\log n + m)$**            | 返回等价元素总个数（与匹配数呈线性）                               |
| 查询   | `lower_bound` / `upper_bound` / `equal_range`     | $O(\log n)$                    | `equal_range(key)` 精准框出全部等价元素的 `[lo, hi)` 区间          |
| 观察器 | `key_comp()` / `value_comp()` / `get_allocator()` | $O(1)$                         | 与 `std::set` 一致                                                 |

### 2.2 实测代码：`insert`、单删 vs 全删、C++17 `extract` 与 `merge`

```cpp title="std::multiset 插入、erase 单删 vs 全删、C++17 extract 与 merge"
#include <iostream>
#include <set>

void print_ms(const char* tag, const std::multiset<int>& ms) {
    std::cout << tag << " (size=" << ms.size() << "): [";
    bool first = true;
    for (int x : ms) {
        if (!first) std::cout << ", ";
        first = false;
        std::cout << x;
    }
    std::cout << "]\n";
}

int main() {
    std::multiset<int> ms{30, 10, 30, 20, 30, 40};

    // 1. insert / emplace 直接返回 iterator（绝不要写成 auto [it, ok] = ms.insert(...)！）
    auto it_new = ms.insert(20);
    std::cout << "inserted = " << *it_new << '\n';
    print_ms("initial", ms); // [10, 20, 20, 30, 30, 30, 40]

    // 2. ✅ 只删【一个】30：先 find 再判非 end() 后 erase(iterator)
    if (auto it = ms.find(30); it != ms.end()) {
        ms.erase(it);
    }
    print_ms("after erase ONE 30", ms); // [10, 20, 20, 30, 30, 40]

    // 3. ⚠️ 按值 erase(key) 会删光【所有】剩余的 30！
    auto removed = ms.erase(30);
    std::cout << "erase(30) removed count = " << removed << '\n';
    print_ms("after erase ALL 30", ms); // [10, 20, 20, 40]

    // 4. C++17 extract(key)：只抽离【一个】匹配节点，零分配改键后插回！
    if (auto nh = ms.extract(20); !nh.empty()) {
        nh.value() = 25;
        ms.insert(std::move(nh));
    }
    print_ms("after extract one 20 -> 25", ms); // [10, 20, 25, 40]

    // 5. C++17 merge：把 other 全部节点（含重复）零拷贝并入 ms，other 彻底变空！
    std::multiset<int> other{20, 25, 50};
    ms.merge(other);
    print_ms("after merge ms", ms);       // [10, 20, 20, 25, 25, 40, 50]
    print_ms("after merge other", other); // []
    return 0;
}
```

> [!TIP]
> **零拷贝去重妙招（C++17）**：把一个 `std::multiset<T>` 合并进一个空的 `std::set<T>`——`std::set<int> uniq; uniq.merge(ms);`——不重复的节点全部零分配移入 `uniq`，所有多余的重复节点会自动留在原 `ms` 里！

---

## 三、查询操作精讲：`equal_range`、范围查询与 `count` 性能陷阱

在 `std::multiset` 中，`equal_range(key)` 终于迎来了真正的高光时刻——它一次性返回 `{lower_bound(key), upper_bound(key)}`，正好覆盖所有等于 `key` 的连续元素区间 `[lo, hi)`：

```cpp title="equal_range 遍历全部重复项、contains 判存在与透明比较器"
#include <iostream>
#include <iterator>
#include <set>
#include <string>
#include <string_view>

int main() {
    std::multiset<int> ms{10, 30, 20, 30, 50, 30, 40};

    // 1. equal_range：O(log n) 框出所有 30 的精确范围 [lo, hi)
    auto [lo, hi] = ms.equal_range(30);
    std::cout << "all 30s (" << std::distance(lo, hi) << " items): ";
    for (auto it = lo; it != hi; ++it) {
        std::cout << *it << ' ';
    }
    std::cout << '\n';

    // 2. 判存在请用 C++20 contains() 或 find() != end()（O(log n)），
    //    不要用 count() > 0（当有大量重复元素时 count() 耗时 O(log n + m)！）
#if __cplusplus >= 202002L || (defined(_MSVC_LANG) && _MSVC_LANG >= 202002L)
    std::cout << std::boolalpha << "contains 30? " << ms.contains(30) << '\n';
#endif
    std::cout << "count(30) = " << ms.count(30) << '\n';

    // 3. C++14 透明比较器 std::less<>：零临时 string 分配查找
    std::multiset<std::string, std::less<>> words{"go", "cpp", "cpp", "rust"};
    std::string_view sv = "cpp";
    auto [w_lo, w_hi] = words.equal_range(sv);
    std::cout << "matches for 'cpp' = " << std::distance(w_lo, w_hi) << '\n';
    return 0;
}
```

---

## 四、经典硬核实战：双 `std::multiset` $O(n \log k)$ 求解「滑动窗口中位数」

在上一篇 [`std::priority_queue` 教程](/blog/posts/cpp-stl-priority-queue-complete-guide/) 中我们提到：`std::priority_queue` 无法直接删除窗口滑出的任意旧元素，只能写繁琐的懒删除。

而在面试名题 **滑动窗口中位数（Sliding Window Median）** 中，窗口内既有**重复数字**，又需要每次滑窗时**精确删除 1 个离开窗口的旧数字**、插入 1 个新数字并实时求中位数——用两个 `std::multiset`（**`low` 存较小的一半，`high` 存较大的一半**）写出来的代码既简洁又绝对 $O(\log k)$：

- 始终维持不变式：`low.size() == high.size()` 或 `low.size() == high.size() + 1`；
- `low` 的最大值（`*low.rbegin()`）$\le$ `high` 的最小值（`*high.begin()`）；
- 奇数窗口中位数直接是 `*low.rbegin()`，偶数窗口中位数是 `(*low.rbegin() + *high.begin()) / 2.0`！

```cpp title="std::multiset 经典实战：O(n log k) 滑动窗口中位数（含单副本精确删除）"
#include <cassert>
#include <cmath>
#include <iostream>
#include <set>
#include <vector>

class MedianWindow {
public:
    void add(int x) {
        if (low_.empty() || x <= *low_.rbegin()) {
            low_.insert(x);
        } else {
            high_.insert(x);
        }
        rebalance();
    }

    void remove_one(int x) {
        // ✅ 精确删除【一个】x：先找位置再用 erase(iterator)
        if (auto it = low_.find(x); it != low_.end()) {
            low_.erase(it);
        } else if (auto it2 = high_.find(x); it2 != high_.end()) {
            high_.erase(it2);
        }
        rebalance();
    }

    double median() const {
        if (low_.size() > high_.size()) {
            return static_cast<double>(*low_.rbegin());
        }
        return (static_cast<double>(*low_.rbegin()) +
                static_cast<double>(*high_.begin())) / 2.0;
    }

private:
    void rebalance() {
        // 维持 low_.size() == high_.size() 或 low_.size() == high_.size() + 1
        while (low_.size() > high_.size() + 1) {
            auto max_low = std::prev(low_.end());
            high_.insert(*max_low);
            low_.erase(max_low);
        }
        while (low_.size() < high_.size()) {
            auto min_high = high_.begin();
            low_.insert(*min_high);
            high_.erase(min_high);
        }
    }

    std::multiset<int> low_;  // 较小的一半，*low_.rbegin() 是左半最大
    std::multiset<int> high_; // 较大的一半，*high_.begin() 是右半最小
};

int main() {
    std::vector<int> nums{1, 3, -1, -3, 5, 3, 6, 7};
    const std::size_t k = 3;
    MedianWindow win;
    std::vector<double> ans;

    for (std::size_t i = 0; i < nums.size(); ++i) {
        win.add(nums[i]);
        if (i >= k) win.remove_one(nums[i - k]);
        if (i + 1 >= k) ans.push_back(win.median());
    }

    // 预期中位数: [1, -1, -1, 3, 5, 6]
    std::vector<double> expected{1.0, -1.0, -1.0, 3.0, 5.0, 6.0};
    assert(ans.size() == expected.size());
    for (std::size_t i = 0; i < ans.size(); ++i) {
        assert(std::abs(ans[i] - expected[i]) < 1e-9);
        std::cout << ans[i] << ' ';
    }
    std::cout << '\n';
    return 0;
}
```

> [!NOTE]
> 在 C++17+ 中，`rebalance()` 里把边界节点从 `low_` 挪到 `high_` 甚至可以用 **`high_.insert(low_.extract(std::prev(low_.end())))`** 实现**零堆分配、零析构的红黑树节点直接转手**！

---

## 五、实战高频避坑清单与现代 C++ 演进速查

### 5.1 使用 `std::multiset` 最容易踩的 4 个高频坑

1. **想删 1 个重复元素，顺手写了 `ms.erase(val)` 结果把全部副本一锅端**：
   记住铁律：删全部写 `ms.erase(val)`；**只删 1 个永远写 `if (auto it = ms.find(val); it != ms.end()) ms.erase(it);`**。
2. **用 `ms.count(val) > 0` 判断元素是否存在**：
   `std::multiset::count` 复杂度是 $O(\log n + m)$；如果容器里塞了 10 万个 `0`，查一次 `ms.count(0)` 会把这 10 万个节点全遍历一遍！判存在务必用 **`ms.contains(val)`**（C++20）或 **`ms.find(val) != ms.end()`**（严格 $O(\log n)$）。
3. **重复度极高时盲用 `std::multiset<T>` 导致内存暴涨**：
   如果你的业务只有几百种不同键值，但每种键重复上万次，**`std::map<T, std::size_t>`（有序计数表）** 每个不同键只占 1 个红黑树节点，省内存几十倍，统计某键出现次数也从 $O(\log n + m)$ 直接降为 $O(\log n)$！
4. **把 `std::multiset::find(k)` 当成一定返回「第一个」匹配元素**：
   `find(k)` 只需返回红黑树搜索路径上**最先撞到的任意一个等价节点**；如果你需要稳定定位到同一批等价元素里的**第一个**（例如删掉最早插入的那个），请用 **`ms.lower_bound(k)`** 并检查 `it != ms.end() && !comp(k, *it)`！

### 5.2 现代 C++（C++11 ~ C++23）演进速查

| 标准版本  | 新增特性                                                   | 实用价值                                                           |
| :-------- | :--------------------------------------------------------- | :----------------------------------------------------------------- |
| **C++11** | 等价元素保序插入、`emplace`/`emplace_hint`、`erase` 返后继 | 同键元素按插入先后稳定排列                                         |
| **C++14** | 透明比较器 `std::less<>` 异构查找                          | 用 `string_view` / `const char*` 零分配查询 `multiset<string>`     |
| **C++17** | CTAD、`extract()`（单节点抽离）、`merge()`（全量迁移）     | 双堆/双红黑树间零堆分配节点转手，或直接合并进 `set` 实现零拷贝去重 |
| **C++20** | `contains()`、`std::erase_if()`、`<=>`                     | 彻底告别拿 $O(\log n + m)$ 的 `count()` 判存在                     |
| **C++23** | `insert_range(rg)`、`std::from_range` 构造                 | 直接用 Ranges 视图批量构建或追加元素                               |

---

### 参考资料

- [cplusplus.com — `std::multiset` Class Template Reference](https://cplusplus.com/reference/set/multiset/)
- [cplusplus.com — `std::multiset::erase` Reference](https://cplusplus.com/reference/set/multiset/erase/)
- [cplusplus.com — `std::multiset::count` Reference](https://cplusplus.com/reference/set/multiset/count/)
- [cplusplus.com — `std::multiset::equal_range` Reference](https://cplusplus.com/reference/set/multiset/equal_range/)
