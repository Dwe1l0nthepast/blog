---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T12:04:30Z
modDatetime: 2027-01-02T12:59:00Z
title: "C++ STL std::multiset 速查与实战手册：全量成员函数、删单与全删陷阱、equal_range 与中位数窗口"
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
description: 面向日常查阅与实战的 std::multiset 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，精准对标 std::set 拆解 5 处高频接口差异（insert 直接返 iterator、erase(key) 全删 vs erase(it) 单删、count 的 O(log n + m) 复杂度、equal_range 遍历与 C++17 extract/merge），并附滑动窗口中位数实战模板。
---

```cpp
#include <set>

template <
    class Key,
    class Compare = std::less<Key>,
    class Alloc   = std::allocator<Key>
>
class multiset;
```

- **底层结构**：与 [`std::set`](/blog/posts/cpp-stl-set-complete-guide/) 同源的**红黑树**，**允许多个等价键共存**；元素存入后同样只读（`const`）。
- **核心复杂度**：插入 / 单删 / 查找 $O(\log n)$ · 按键全删 `erase(k)` / `count(k)` 为 **$O(\log n + m)$**（$m$ 为匹配重复个数）· 取极值 `*begin()`/`*rbegin()` $O(1)$。
- **迭代器类别**：只读双向迭代器；同一键的多个等价元素在树中**按中序相邻排列**（C++11 起新插入元素保证位于已有等价元素组的末尾）。
- **一句话选型**：需要**有序 + 允许重复 + 支持任意值动态删除**（滑动窗口中位数、动态排行榜、可删堆）时首选；若只是统计每个值出现次数且重复极多，优先用 `std::map<Key, size_t>` 更省内存。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::multiset`](https://cplusplus.com/reference/set/multiset/)，标粗处为与 `std::set` **语义或返回值不同**的关键接口。

| 分类         | 函数 / 语法                                       | 返回值                        | 复杂度                    | 一句话说明                                                   |
| :----------- | :------------------------------------------------ | :---------------------------- | :------------------------ | :----------------------------------------------------------- |
| **构造赋值** | `multiset(...)` / `operator=`                     | — / `multiset&`               | $O(1)$ / $O(n \log n)$    | 保留所有重复元素，按 `Compare` 排序                          |
| **迭代器**   | `begin` / `end` / `cbegin` / `cend` / `r*`        | 只读双向迭代器                | $O(1)$                    | 中序有序遍历，等价重复元素彼此相邻                           |
| **容量查询** | `empty()` / `size()` / `max_size()`               | `bool` / `size_type`          | $O(1)$                    | `size()` 统计**包含重复项的总节点数**                        |
| **修改器**   | **`insert(val)`**                                 | **`iterator`**（非 `pair`！） | $O(\log n)$               | **永远成功**，直接返回新元素迭代器                           |
|              | `insert(hint, val)`                               | `iterator`                    | 提示准确时摊还 $O(1)$     | 带提示插入                                                   |
|              | `insert(first, last)` / `insert(ilist)`           | `void`                        | $O(k \log(n+k))$          | 批量插入，保留全部重复                                       |
|              | **`emplace(args...)`**                            | **`iterator`**（非 `pair`！） | $O(\log n)$               | 原地构造插入，直接返回新元素迭代器（C++11）                  |
|              | `emplace_hint(hint, args...)`                     | `iterator`                    | 提示准确时摊还 $O(1)$     | 带提示原地构造（C++11）                                      |
|              | **`erase(key)`**                                  | **`size_type`**（删掉的总数） | **$O(\log n + m)$**       | **⚠️ 删除所有等于 `key` 的副本！**                           |
|              | **`erase(pos)`** / `erase(f, l)`                  | `iterator`（被删后继）        | 摊还 $O(1)$ / $O(k)$      | **按迭代器只删这 1 个副本**（单删必用此重载！）              |
|              | `clear()` / `swap(other)`                         | `void`                        | $O(n)$ / $O(1)$           | 清空全部节点 / $O(1)$ 交换红黑树                             |
|              | **`extract(key)`** / `extract(pos)`               | `node_type`                   | $O(\log n)$ / 摊还 $O(1)$ | **C++17** 按键摘下**其中一个**节点（不是全部！）             |
|              | **`merge(source)`**                               | `void`                        | $O(m \log(n+m))$          | **C++17** 零分配**全部吸干** `source` 中所有节点（含重复项） |
| **有序查询** | `find(key)`                                       | `iterator`                    | $O(\log n)$               | 返回指向**任意一个**等价元素的迭代器（不保证是第一个！）     |
|              | **`count(key)`**                                  | `size_type`                   | **$O(\log n + m)$**       | 统计等于 `key` 的副本数（**别用来判存在，用 `contains`！**） |
|              | `contains(key)`                                   | `bool`                        | **$O(\log n)$**           | **C++20** 判存在首选（不线性扫描全部重复副本）               |
|              | `lower_bound(key)` / `upper_bound(key)`           | `iterator`                    | $O(\log n)$               | 分别定位等价区间的**首节点**和**尾后哨兵**                   |
|              | **`equal_range(key)`**                            | `pair<iterator, iterator>`    | $O(\log n)$               | 一次返回所有等于 `key` 的精确半开区间 `[lo, hi)`             |
| **观察器**   | `key_comp()` / `value_comp()` / `get_allocator()` | 比较器 / 配置器               | $O(1)$                    | 观察当前比较器或配置器                                       |
| **非成员**   | `==` `!=` `<` `<=` `>` `>=` / `std::swap`         | `bool` / `void`               | $O(n)$ / $O(1)$           | 按有序序列逐元素比较 / 交换                                  |
|              | `std::erase_if(ms, pred)`                         | `size_type`                   | $O(n)$                    | **C++20** 按条件批量删除                                     |

---

## 二、与 `std::set` 的 5 大核心接口差异（必看防踩坑）

### 2.1 `insert()` / `emplace()` 直接返回 `iterator`

因为允许重复，单元素插入永远不会因冲突失败，返回值直接是 **`iterator`** 而非 `pair<iterator, bool>`。因此**不能**写 `auto [it, ok] = ms.insert(x);`（会编译报错）。

### 2.2 头号大坑：`erase(key)` 全删 vs `erase(it)` 单删

- `ms.erase(5);` —— 把树里**所有的 `5` 一锅端全删掉**，返回删除个数；
- **只想删掉 1 个 `5` 的唯一正确写法**：

```cpp
if (auto it = ms.find(5); it != ms.end()) {
    ms.erase(it);  // 传入迭代器，精准只删 1 个节点！
}
```

> [!WARNING]
> **切勿裸写 `ms.erase(ms.find(5))` 而不判 `end()`**：若 `5` 不在 `ms` 中，`ms.find(5)` 返回 `ms.end()`，把 `end()` 传给 `erase()` 是直接的**未定义行为（UB）**！

### 2.3 `count(key)` 的 $O(\log n + m)$ 复杂度陷阱

在 `std::set` 中 `count(k)` 永远是 $O(\log n)$；但在 `std::multiset` 中，`count(k)` 必须逐个统计全部 $m$ 个重复节点，复杂度为 **$O(\log n + m)$**。若 10 万个元素里有 9 万个相同值，用 `if (ms.count(k))` 判存在会直接退化为 **$O(n)$**！

- 判是否存在：C++20 用 **`ms.contains(k)`**，C++11–17 用 **`ms.find(k) != ms.end()`**，严格 $O(\log n)$。

### 2.4 `equal_range(key)`：遍历或批量删除等价组的标准工具

`find(key)` 只保证返回一个等价节点，**不保证**它是该等价组的第一个；若要按顺序遍历某键的全部等价副本，直接用 `equal_range(key)` 取出 `[first, second)`：

```cpp title="单删 vs 全删、equal_range 遍历与 C++17 extract/merge 行为"
#include <iostream>
#include <set>

int main() {
    std::multiset<int> ms{10, 20, 20, 20, 30};

    // 1. insert 直接返回 iterator
    auto it_new = ms.insert(20);  // 现在有 4 个 20
    std::cout << "inserted=" << *it_new << ", count(20)=" << ms.count(20) << '\n';

    // 2. 精准单删 1 个 20（先 find 并判 end）
    if (auto it = ms.find(20); it != ms.end()) {
        ms.erase(it);  // 剩余 3 个 20
    }

    // 3. equal_range 遍历全部等于 20 的元素
    auto [lo, hi] = ms.equal_range(20);
    std::cout << "all 20s: ";
    for (auto it = lo; it != hi; ++it) std::cout << *it << ' ';
    std::cout << '\n';

    // 4. C++17 extract(key) 仅摘下 1 个副本（不是全部）
    if (auto nh = ms.extract(20); !nh.empty()) {
        nh.value() = 25;
        ms.insert(std::move(nh));  // 剩余 2 个 20，新增 1 个 25
    }

    // 5. erase(key) 全删剩余全部 20
    std::size_t removed = ms.erase(20);
    std::cout << "erased all 20s: " << removed << ", final: ";
    for (int x : ms) std::cout << x << ' ';  // 10 25 30
    std::cout << '\n';
    return 0;
}
```

### 2.5 C++17 `extract()` 与 `merge()` 的差异

- `ms.extract(key)`：只摘下**单个**等价节点，剩余副本不动；
- `ms.merge(other)`：由于目标允许重复，**零拷贝吸走 `other` 的全部节点**，`other` 必定变空（且 `other` 可以是 `std::set` 或 `std::multiset`）。

---

## 三、选型对比：`std::multiset<T>` vs `std::map<T, size_t>` vs `std::priority_queue`

| 需求场景                         | 推荐容器                                      | 理由                                                            |
| :------------------------------- | :-------------------------------------------- | :-------------------------------------------------------------- |
| 重复值极多，仅需有序与频次计数   | `std::map<T, std::size_t>`                    | 相同键合并为 1 个节点，大幅节省节点内存与树高                   |
| 需要支持**任意元素删除**的有序堆 | **`std::multiset<T>`**                        | `priority_queue` 不支持任意删；`multiset` 支持 $O(\log n)$ 单删 |
| 只取堆顶且极少按值删             | `std::priority_queue<T>`                      | 底层连续 `vector`，缓存命中率远超红黑树                         |
| 键相同但**附属负载字段不同**     | `std::multiset<Item, Cmp>` 或 `std::multimap` | `map<T, size_t>` 无法区分等价键的不同载荷                       |

---

## 四、高频实战：滑动窗口中位数（双 `multiset` 对顶维护）

维护两个有序多重集合：`lo` 存较小的一半（大小始终等于 `hi.size()` 或 `hi.size() + 1`），`hi` 存较大的一半。滑出窗口的旧元素通过 `erase(find(out))` 实现 **$O(\log k)$ 精准单删**，中位数 $O(1)$ 即刻可读：

```cpp title="双 std::multiset 维护滑动窗口中位数（O(n log k)）"
#include <iomanip>
#include <iostream>
#include <set>
#include <vector>

class MedianWindow {
public:
    void add(int x) {
        if (lo_.empty() || x <= *lo_.rbegin()) {
            lo_.insert(x);
        } else {
            hi_.insert(x);
        }
        rebalance();
    }

    void remove(int x) {
        if (auto it = lo_.find(x); it != lo_.end()) {
            lo_.erase(it);  // 必须单删！绝不能用 lo_.erase(x)
        } else if (auto it2 = hi_.find(x); it2 != hi_.end()) {
            hi_.erase(it2);
        }
        rebalance();
    }

    double median() const {
        if (lo_.size() > hi_.size()) return static_cast<double>(*lo_.rbegin());
        return (static_cast<double>(*lo_.rbegin()) + static_cast<double>(*hi_.begin())) / 2.0;
    }

private:
    void rebalance() {
        while (lo_.size() > hi_.size() + 1) {
            auto nh = lo_.extract(std::prev(lo_.end()));  // C++17 零分配转移节点
            hi_.insert(std::move(nh));
        }
        while (lo_.size() < hi_.size()) {
            auto nh = hi_.extract(hi_.begin());
            lo_.insert(std::move(nh));
        }
    }

    std::multiset<int> lo_;  // 较小一半，最大值在 *lo_.rbegin()
    std::multiset<int> hi_;  // 较大一半，最小值在 *hi_.begin()
};

int main() {
    std::vector<int> nums{1, 3, -1, -3, 5, 3, 6, 7};
    constexpr std::size_t k = 3;
    MedianWindow mw;
    std::cout << std::fixed << std::setprecision(1);
    for (std::size_t i = 0; i < nums.size(); ++i) {
        mw.add(nums[i]);
        if (i >= k) mw.remove(nums[i - k]);
        if (i + 1 >= k) std::cout << mw.median() << ' ';
    }
    std::cout << '\n';  // 1.0 -1.0 -1.0 3.0 5.0 6.0
    return 0;
}
```

---

## 五、高频避坑速查

| 坑点                                | 正确做法                                                                |
| :---------------------------------- | :---------------------------------------------------------------------- |
| **误用 `ms.erase(val)` 想删一个**   | 务必先 `auto it = ms.find(val); if (it != ms.end()) ms.erase(it);`      |
| **误用 `ms.count(val)` 判存在**     | 大量重复时退化为 $O(n)$；改用 C++20 `ms.contains(val)` 或 `find != end` |
| **把 `ms.end()` 直接传给 `erase`**  | `find` 找不到时返回 `end()`，必须先判 `it != ms.end()`                  |
| **跨树迁移节点用 `erase`+`insert`** | 用 C++17 `extract(it)` + `insert(std::move(nh))` 零堆分配搬移           |

---

## 参考资料

1. [cplusplus.com — `std::multiset` 官方参考文档](https://cplusplus.com/reference/set/multiset/)
2. [cplusplus.com — `std::multiset::erase` 参考](https://cplusplus.com/reference/set/multiset/erase/)
3. [cplusplus.com — `std::multiset::equal_range` 参考](https://cplusplus.com/reference/set/multiset/equal_range/)
4. 本专栏关联篇：[std::set 速查手册](/blog/posts/cpp-stl-set-complete-guide/)、[std::priority_queue 速查手册](/blog/posts/cpp-stl-priority-queue-complete-guide/)、[std::unordered_multiset 速查手册](/blog/posts/cpp-stl-unordered-multiset-complete-guide/)
