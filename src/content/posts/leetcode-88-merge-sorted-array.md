---
author: Dwe1l0nthepast
pubDatetime: 2026-12-27T05:50:00Z
title: "LeetCode 88. 合并两个有序数组：为什么必须「逆向三指针」从后往前填？"
featured: false
draft: false
tags:
  - 数据结构
  - 算法
  - 数组
  - 双指针
  - LeetCode
series:
  name: 数据结构与算法刷题
  group: 数组
  groupOrder: 1
  order: 4
description: 顺序表经典双指针三连压轴题！围绕 LeetCode 88（合并两个有序数组），剖析为何正向归并会踩踏未读数据而逆向三指针能达成 O(m+n) 时间、O(1) 原地空间，用一行数学不变量严格证明 idx 永不覆盖 pos1，并对比保留初版双 while 写法与规范单 while 精简版。
---

这是「顺序表原地双指针三连」的压轴一题：**LeetCode 88. 合并两个有序数组（Merge Sorted Array）**。前面两篇（[LC 26](/blog/posts/leetcode-26-remove-duplicates-from-sorted-array/)、[LC 27](/blog/posts/leetcode-27-remove-element/)）都是单数组内部的同向/相向双指针，本题则把难度拉到了 **两个有序数组的原地归并**——背后其实就是归并排序（Merge Sort）最核心的 `merge` 动作，外加一个极其巧妙的「**倒着填**」空间优化。

---

## 一、题目回顾与核心洞察

### 1. 题目描述

给你两个按 **非递减顺序** 排列的整数数组 `nums1` 和 `nums2`，另有两个整数 `m` 和 `n`，分别表示 `nums1` 和 `nums2` 中的元素数目。

请你 **合并 `nums2` 到 `nums1` 中**，使合并后的数组同样按 **非递减顺序** 排列。

> **注意**：`nums1` 的初始长度为 `m + n`，其中前 `m` 个元素表示应合并的元素，后 `n` 个元素为 `0`，应忽略。`nums2` 的长度为 `n`。

**示例 1：**

```text
输入：nums1 = [1, 2, 3, 0, 0, 0], m = 3, nums2 = [2, 5, 6], n = 3
输出：[1, 2, 2, 3, 5, 6]
```

**示例 2 / 3（关键边界）：**

```text
nums1 = [1], m = 1, nums2 = [],  n = 0  →  输出：[1]
nums1 = [0], m = 0, nums2 = [1], n = 1  →  输出：[1]
```

### 2. 核心破局：为什么必须「从后往前」填？

如果按常规思维 **从左往右** 归并：假设 `nums1 = [4, 5, 6, 0, 0, 0]`、`nums2 = [1, 2, 3]`，当把 `1` 写入 `nums1[0]` 时，原本还没参与比较的 `4` 直接就被覆盖销毁了！所以正向归并不得不额外申请一个长度为 `m + n` 的临时数组（空间复杂度 $O(m + n)$）。

**换个视角看 `nums1`**：它的前 `m` 格装满待读数据，**后 `n` 格全是空出来的安全缓冲槽**！既然空位在尾部，那我们就 **倒过来从后往前填**——每次比较 `nums1[pos1]` 和 `nums2[pos2]`，把 **较大者** 放进写指针 `nums1[idx]`！

### 3. 一行数学证明：写指针 `idx` 绝对不会覆盖 `nums1[pos1]`

很多人第一次写逆向三指针时心里总犯嘀咕：「写着写着，`idx` 会不会追上并覆盖掉还没读过的 `nums1[pos1]`？」

其实一行数学不变量就能彻底打消疑虑：

- 初始状态：`pos1 = m - 1`，`pos2 = n - 1`，`idx = m + n - 1`，显然满足：
  $$
  \text{idx} = \text{pos1} + \text{pos2} + 1
  $$
- 每轮循环：`idx` 严格减 `1`，同时 `pos1` 或 `pos2` **恰好有一个** 减 `1`，因此等式 $\text{idx} = \text{pos1} + \text{pos2} + 1$ 在整个执行过程中 **恒成立**！
- **推论 1（永不覆盖）**：只要 `nums2` 还有元素未合并（$\text{pos2} \ge 0$），必有：
  $$
  \text{idx} = \text{pos1} + (\text{pos2} + 1) \ge \text{pos1} + 1 > \text{pos1}
  $$
  写指针 `idx` 永远严格跑在读指针 `pos1` 右侧，**不可能覆盖未读元素**！
- **推论 2（无需处理 `pos1` 剩余）**：一旦 `nums2` 先耗尽（$\text{pos2} = -1$），立刻得到 $\text{idx} = \text{pos1}$——这意味着 `nums1[0..pos1]` 早已原封不动地待在最终正确的位置上，**直接结束循环即可，根本不需要再写一个 `while (pos1 >= 0)`**！

下面这张图把正向冲突、逆向步进演示和这行数学不变量完整串联在一起：

![LeetCode 88 合并两个有序数组：逆向三指针原地归并与永不覆盖证明](../../assets/images/leetcode-88-merge-sorted-array/reverse-merge-invariant.svg)

---

## 二、代码实现：我的初版写法 vs 规范精简版

### 1. 我的初版写法（C++ 双 `while` 版，已 AC）

```cpp
class Solution {
public:
    void merge(vector<int>& nums1, int m, vector<int>& nums2, int n) {
        int pos1 = m - 1, pos2 = n - 1, idx = m + n - 1;
        while (pos1 >= 0 && pos2 >= 0) {
            if (nums1[pos1] > nums2[pos2]) {
                nums1[idx] = nums1[pos1];
                pos1--;
            } else {
                nums1[idx] = nums2[pos2];
                pos2--;
            }
            idx--;
        }

        while (pos2 >= 0) {
            nums1[idx] = nums2[pos2];
            pos2--;
            idx--;
        }
    }
};
```

> [!TIP]
> **先点赞初版的两个高水平细节：**
>
> 1. 你已经直接悟透了 **逆向三指针**，一步到位达成 $O(m + n)$ 时间、$O(1)$ 空间最优解；
> 2. 收尾时你只写了 `while (pos2 >= 0)` 而没有多写多余的 `while (pos1 >= 0)`，说明已经隐约抓住了「`nums1` 剩余元素已在原地」的本质！而且双 `while` 写法在主循环内少了一次 `pos1 >= 0` 的分支判断，在工程性能上其实非常优秀。

### 2. 进阶规范版（单 `while` 精简写法 + 格式规范化）

如果你追求极致简洁、零重复写入逻辑，可以把两个 `while` 合并成唯一一个 `while (pos2 >= 0)`：

```cpp
class Solution {
public:
    void merge(vector<int>& nums1, int m, const vector<int>& nums2, int n) {
        int pos1 = m - 1;
        int pos2 = n - 1;
        int idx = m + n - 1;

        // 只要 nums2 还有待合并元素就继续；pos2 < 0 时 nums1 前段已在正确位置，直接结束
        while (pos2 >= 0) {
            if (pos1 >= 0 && nums1[pos1] > nums2[pos2]) {
                nums1[idx--] = nums1[pos1--];
            } else {
                nums1[idx--] = nums2[pos2--];
            }
        }
    }
};
```

> [!NOTE]
> **初版（双 `while`）vs 精简版（单 `while`）怎么选？**
>
> - **格式与可读性优化**：运算符前后留空格（`pos1 >= 0 && pos2 >= 0`）、`if / else` 花括号与空格对齐；工程中对只读入参 `nums2` 加 `const`（注意在 LeetCode 判题签名中需保持官方的 `vector<int>& nums2` 原签名）；
> - **单 `while` 版**：把「从 `nums2` 取值」的两处逻辑合二为一，代码只有 9 行，面试白板手写最清爽；
> - **双 `while` 版（你的初版）**：主循环内部少一次 `pos1 >= 0` 判定，且第二个循环可以用 `std::copy` / `memcpy` 直接整块搬运剩余的 `nums2[0..pos2]`，在极大数据量下分支预测更友好。两者都是满分写法！

---

## 三、三种解法全维度对比

| 解法                         | 核心思路                                   | 时间复杂度              | 空间复杂度     | 推荐度         |
| :--------------------------- | :----------------------------------------- | :---------------------- | :------------- | :------------- |
| **1. 直接拼接后排序**        | 把 `nums2` 拷进 `nums1` 尾部再 `sort`      | $O((m + n)\log(m + n))$ | $O(\log(m+n))$ | 仅作保底       |
| **2. 正向双指针 + 辅助数组** | 从左往右双指针归并进新数组，再拷回 `nums1` | $O(m + n)$              | $O(m + n)$     | 思路直观       |
| **3. 逆向三指针（最优解）**  | 利用尾部 `n` 个空槽，从右往左挑大值落位    | **$O(m + n)$**          | **$O(1)$**     | **面试首选 ★** |

---

## 四、三连收官小结：顺序表原地双指针的统一心法

回头串一下这三道紧跟在 [《动态顺序表（SeqList）》](/blog/posts/ds-impl-01-dynamic-seqlist/) 之后的经典题，你会发现它们全都在练同一件底层基本功——**「在连续数组里，让写指针永远不踩踏尚未读取的数据」**：

- **[LC 26 删除重复项](/blog/posts/leetcode-26-remove-duplicates-from-sorted-array/)**：同向快慢指针，读快写慢（`slow <= fast`），写指针永远追不上读指针；
- **[LC 27 移除元素](/blog/posts/leetcode-27-remove-element/)**：同向保序（`slow <= fast`）或相向尾补（`left < right`），把 $O(n^2)$ 重复左移压缩成单趟 $O(n)$；
- **LC 88 合并有序数组（本篇）**：正向会踩踏，就反过来 **逆向从后往前写**（`idx > pos1`），把 $O(m+n)$ 空间压缩回原地 $O(1)$！
