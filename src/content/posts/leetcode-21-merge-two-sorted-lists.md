---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T08:55:00Z
title: "LeetCode 21. 合并两个有序链表：虚拟头节点「拉拉链」归并与 O(1) 整段尾接"
featured: false
draft: false
tags:
  - 数据结构
  - 算法
  - 链表
  - 双指针
  - LeetCode
series:
  name: 数据结构与算法刷题
  group: 链表
  groupOrder: 2
  order: 3
description: 数组归并 LC 88 的链表姊妹题！围绕 LeetCode 21（合并两个有序链表），保留初版 AC 代码并给出栈上哨兵 + 稳定归并（<=）的工程规范版，图解「拉拉链」正向归并与链表独有的 O(1) 整段尾接优势，同时补充递归写法对照与跨题底层剖析。
---

前几天刚写完 [LeetCode 88. 合并两个有序数组](/blog/posts/leetcode-88-merge-sorted-array/)，今天立刻迎来它的链表姊妹篇——**LeetCode 21. 合并两个有序链表（Merge Two Sorted Lists）**！

把这两道题放在一起对比会收获极佳的底层通透感：数组归并因为连续内存会踩踏未读元素，被迫发明了「逆向三指针从后往前填」；而到了单链表上，只需轻轻挪动 `next` 指针，不仅可以直接 **正向「拉拉链」**，收尾时还能靠链表独有的结构优势实现 **$O(1)$ 整段挂接**！

---

## 一、题目回顾与核心洞察

### 1. 题目描述

将两个升序链表合并为一个新的 **升序链表** 并返回。新链表是通过拼接给定的两个链表的所有节点组成的。

**示例 1：**

```text
输入：l1 = [1, 2, 4], l2 = [1, 3, 4]
输出：[1, 1, 2, 3, 4, 4]
```

**示例 2 / 3（空链表边界）：**

```text
输入：l1 = [], l2 = []   → 输出：[]
输入：l1 = [], l2 = [0]  → 输出：[0]
```

### 2. 三大破题妙招

1. **虚拟头节点 `dummy` 消除首节点特判**：如果没有哨兵节点，一开始就得写一堆 `if/else` 决定谁当新链表的头节点，还得特判 `list1` 或 `list2` 为空。延续 [LeetCode 203](/blog/posts/leetcode-203-remove-linked-list-elements/) 总结的哨兵套路，放一个虚拟头节点 `dummy` 并让尾指针 `cur` 指向它，一切瞬间统一！
2. **正向双指针「拉拉链」**：只要 `list1` 和 `list2` 都不为空，每轮比较两者的队头元素，把较小节点直接挂到 `cur->next`，对应链表指针与 `cur` 同步前进一格。
3. **链表独有的 $O(1)$ 整段尾接**：当某一条链表率先耗尽退出循环时，另一条链表剩下的部分 **本来就已经排好序且首尾相连**！根本不需要像数组那样写个 `while` 循环逐个拷贝，只需一句：
   ```cpp
   cur->next = (list1 == nullptr) ? list2 : list1;
   ```
   一步 $O(1)$ 就把整段尾巴直接接上了！

下面这张图把「拉拉链」归并、$O(1)$ 尾接以及它与数组归并（LC 88）的底层差异一次讲透：

![LeetCode 21 合并两个有序链表：虚拟头节点拉拉链归并与 O(1) 整段尾接](../../assets/images/leetcode-21-merge-two-sorted-lists/zipper-merge-and-tail-splice.svg)

---

## 二、解法一：迭代双指针 + 虚拟头节点（最优解）

### 1. 我的初版写法（C++，已 AC）

```cpp
class Solution {
public:
    ListNode* mergeTwoLists(ListNode* list1, ListNode* list2) {
        ListNode* ans = new ListNode(0);
        ListNode* cur = ans;
        while (list1 && list2) {
            if (list1->val < list2->val) {
                cur->next = list1;
                list1 = list1->next;
            } else {
                cur->next = list2;
                list2 = list2->next;
            }
            cur = cur->next;
        }
        cur->next = (list1 == nullptr) ? list2 : list1;
        return ans->next;
    }
};
```

> [!TIP]
> **给初版写法点赞：**
> 已经直接用上了 **虚拟头节点** 和 **`cur->next = (list1 == nullptr) ? list2 : list1;` 一步 $O(1)$ 尾接**，既零多余循环，又天然兼容 `l1 = [], l2 = []` 与单边为空的所有边界情况，非常干净！

### 2. 进阶规范版（栈上哨兵零泄漏 + `<=` 保持稳定归并）

在初版基础上只需做两处极小的工程打磨，就能达到满分工业级质感：

```cpp
class Solution {
public:
    ListNode* mergeTwoLists(ListNode* list1, ListNode* list2) {
        // 1. 栈上创建虚拟头节点，无需 new/delete，杜绝哨兵节点内存泄漏
        ListNode dummy(0);
        ListNode* cur = &dummy;

        while (list1 != nullptr && list2 != nullptr) {
            // 2. 用 <= 而非 <：值相等时优先取前面链表的节点，保证「稳定归并」
            if (list1->val <= list2->val) {
                cur->next = list1;
                list1 = list1->next;
            } else {
                cur->next = list2;
                list2 = list2->next;
            }
            cur = cur->next;
        }

        // O(1) 整段挂接尚未耗尽的那条剩余子链
        cur->next = (list1 != nullptr) ? list1 : list2;
        return dummy.next;
    }
};
```

> [!NOTE]
> **为什么要把 `<` 改成 `<=`？（隐藏加分项：归并稳定性）**
> 在本题纯整数节点上，`<` 和 `<=` 结果完全一样；但一旦把该函数作为子模块拿去做 **链表归并排序（LeetCode 148）** 或对业务对象按某主键排序，遇到相等元素时优先摘取左侧链表 `list1` 的节点，就能严格保持相等元素的原始相对顺序，实现 **稳定排序（Stable Sort）**！

---

## 三、解法二：递归写法（感受链表的天然递归结构）

单链表本身就是一个递归定义的结构：「一个头节点 + 一条更短的子链表」。用递归思路描述合并，逻辑极其优雅：

- **基准条件**：若 `list1` 为空直接返回 `list2`，若 `list2` 为空直接返回 `list1`；
- **递推子问题**：谁的头节点值更小（相等优先取 `list1`），谁就当合并后的新头，然后让它的 `next` 指向 **剩余两条子链表递归合并的结果**！

```cpp
class Solution {
public:
    ListNode* mergeTwoLists(ListNode* list1, ListNode* list2) {
        if (list1 == nullptr) return list2;
        if (list2 == nullptr) return list1;

        if (list1->val <= list2->val) {
            list1->next = mergeTwoLists(list1->next, list2);
            return list1;
        } else {
            list2->next = mergeTwoLists(list1, list2->next);
            return list2;
        }
    }
};
```

虽然递归版只有短短 10 行，但每次合并都会压入一层函数调用栈，空间复杂度退化为 **$O(m + n)$**；当链表长度达到数十万级时甚至有 **栈溢出（Stack Overflow）** 风险。因此 **面试与工程实践请始终首选解法一（迭代 + 栈上哨兵，$O(1)$ 空间）**。

---

## 四、高频踩坑自查清单

1. **漏写 `cur = cur->next;`**：挂接完节点后忘记推进尾指针 `cur`，会导致下一轮不断覆盖同一个 `cur->next`，最终只剩最后接上的尾巴；
2. **返回了 `cur->next` 而不是 `dummy.next`**：循环结束后 `cur` 早已跑到了新链表末端，必须返回固定在起点的 `dummy.next`；
3. **堆上 `new ListNode(0)` 忘记释放**：在 C++ 中直接用栈上局部对象 `ListNode dummy(0);` 最干净，既无堆分配开销，也无内存泄漏；
4. **收尾多写了一层 `while (list1)` 循环**：虽然结果正确，但浪费了链表天然有序连通的优势——直接改一次 `cur->next` 即可 $O(1)$ 收官。

---

## 五、两种解法复杂度对比与延伸题预告

设两条链表长度分别为 $m$ 和 $n$：

| 解法                              | 时间复杂度     | 空间复杂度 | 栈溢出风险   | 推荐度         |
| :-------------------------------- | :------------- | :--------- | :----------- | :------------- |
| **解法一：迭代 + 栈上虚拟头节点** | **$O(m + n)$** | **$O(1)$** | 无           | **面试首选 ★** |
| **解法二：递归分治合并**          | $O(m + n)$     | $O(m + n)$ | 长链表有风险 | 拓展思维       |

> [!TIP]
> **把刚刚刷完的这两题拼起来，会发生什么？**
>
> - **[LC 876 链表的中间结点（上中点模板）](/blog/posts/leetcode-876-middle-of-the-linked-list/)** → 把任意一条链表从正中一分为二；
> - **LC 21 合并两个有序链表（本篇）** → 把两条有序子链表 $O(1)$ 空间合并成一条！
>
> **「找中点断链 + 递归左右排序 + 合并两个有序链表」** 三步拼在一起，就是经典的 **LeetCode 148. 排序链表（$O(n \log n)$ 链表归并排序）**——刷题体系彻底打通！
