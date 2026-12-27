---
author: Dwe1l0nthepast
pubDatetime: 2026-12-27T05:45:00Z
title: "LeetCode 27. 移除元素：从暴力挪动到同向快慢指针与相向头尾交换"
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
  order: 3
description: 顺序表经典双指针三连之二！围绕 LeetCode 27（移除元素），完整保留初版代码并抓出一处隐蔽的「变量遮蔽」C++ 细节，图解对比「同向快慢指针（保序）」与「相向双指针尾部补洞（最少赋值）」两种 O(n) 原地解法，并厘清它与 LC 26 返回 slow vs slow+1 的区间差异。
---

这是「顺序表原地双指针三连」的第二题：**LeetCode 27. 移除元素（Remove Element）**。它与上一篇 [LeetCode 26. 删除有序数组中的重复项](/blog/posts/leetcode-26-remove-duplicates-from-sorted-array/) 堪称孪生兄弟，但藏着两个极好的学习点：一个是代码里容易忽视的 **变量遮蔽（Variable Shadowing）** 细节，另一个是如何利用题目条件把 **写操作次数压到理论下限**。

---

## 一、题目回顾与核心洞察

### 1. 题目描述

给你一个数组 `nums` 和一个值 `val`，你需要 **原地** 移除所有数值等于 `val` 的元素。**元素的顺序可能发生改变**。然后返回 `nums` 中与 `val` 不同的元素的数量 `k`。

**示例 1：**

```text
输入：nums = [3, 2, 2, 3], val = 3
输出：2, nums = [2, 2, _, _]
解释：函数应该返回 k = 2，并且 nums 的前两个元素均为 2。
```

**示例 2：**

```text
输入：nums = [0, 1, 2, 2, 3, 0, 4, 2], val = 2
输出：5, nums = [0, 1, 4, 0, 3, _, _, _]
```

### 2. 两种 $O(n)$ 原地思路全景对比

如果每遇到一个 `val` 就把后面所有元素整体左移一格（顺序表 `SLErase` 思路），最坏需要 $O(n^2)$ 时间。改用双指针后，其实存在 **两种** 均满足 $O(n)$ 时间、$O(1)$ 空间的优雅解法：

- **策略 A（同向快慢指针）**：维护左闭右开有效区 `[0, slow)`，`fast` 遇到不等于 `val` 的元素就依次拷到 `nums[slow++]`。**优点是保持原顺序**，写法极其通用；
- **策略 B（相向双指针 · 尾部补洞）**：题目明确写了 **「元素的顺序可能发生改变」**！如果待删除的 `val` 很少（例如 `[3, 1, 2, 4, 5, 6]` 删 `3`），根本没必要把后面的 `1, 2, 4, 5, 6` 全部往前搬一遍——直接拿数组最后一个元素 `6` 塞进 `3` 的洞里，**只赋值 1 次就收工**！

![LeetCode 27 移除元素：同向快慢指针与相向头尾交换双策略对比](../../assets/images/leetcode-27-remove-element/remove-element-two-strategies.svg)

---

## 二、策略 A：同向快慢指针（我的初版 vs 进阶规范版）

### 1. 我的初版写法（C++，已 AC）

```cpp
class Solution {
public:
    int removeElement(vector<int>& nums, int val) {
        int low = 0, fast = 0;
        for (int fast = 0; fast < nums.size(); ++fast) {
            if (nums[fast] != val) {
                nums[low] = nums[fast];
                low++;
            }
        }
        return low;
    }
};
```

### 2. 进阶规范版（修复变量遮蔽 + 精简循环）

```cpp
class Solution {
public:
    int removeElement(vector<int>& nums, int val) {
        int slow = 0; // 有效区为左闭右开 [0, slow)
        for (int x : nums) {
            if (x != val) {
                nums[slow++] = x;
            }
        }
        return slow;
    }
};
```

> [!WARNING]
> **代码体检：抓出初版里一处容易被编译器静默放过的「变量遮蔽（Variable Shadowing）」！**
>
> 仔细看初版第 4 行和第 5 行：
>
> ```cpp
> int low = 0, fast = 0;                    // 外层 fast（全程从未被使用！）
> for (int fast = 0; fast < nums.size(); ++fast) { // 内层重新声明了同名 fast，遮蔽了外层！
> ```
>
> 在 C++ 里这是合法语法所以直接 AC 了，但开启 `-Wshadow -Wunused-variable` 时编译器会立即报两条告警。在复杂业务代码里，变量遮蔽经常导致「以为改了外层变量，实际改的是内层局部副本」的恶性 Bug！
>
> **规范版改动汇总**：
>
> 1. 删掉冗余的外层 `fast`，并用范围 `for (int x : nums)` 替代下标循环，彻底杜绝遮蔽与 `int` / `size_t` 混比；
> 2. 指针命名统一为 `slow`（与 LC 26 保持风格一致，语义更准确；初版拼成了 `low`）。

---

## 三、策略 B：相向双指针（尾部补洞，最少赋值优化）

当数组很长但 `val` 出现次数极少时，策略 B 可以大幅减少无用的写内存操作：

```cpp
class Solution {
public:
    int removeElement(vector<int>& nums, int val) {
        int left = 0;
        int right = static_cast<int>(nums.size()); // 左闭右开有效区 [left, right)

        while (left < right) {
            if (nums[left] == val) {
                // 拿末尾元素直接补洞，有效长度减 1
                // 注意：这里绝对不能 left++！因为刚补进来的末尾元素可能也等于 val，下一轮要复查
                nums[left] = nums[--right];
            } else {
                ++left;
            }
        }
        return left;
    }
};
```

> [!TIP]
> **这道题最容易踩的坑（策略 B）：为什么补洞后 `left` 不能自增？**
> 假设 `nums = [3, 2, 3], val = 3`：第 1 轮 `left = 0` 遇到 `3`，把末尾的 `nums[2] = 3` 补到了 `nums[0]`，同时 `right` 缩到 `2`。如果此时草率执行 `left++`，刚刚补进来的那个 `3` 就永远漏检了！保持 `left` 原地不动，下一轮会重新检查它，直到补进来的不是 `val` 才放行。

---

## 四、横向对比：为什么 LC 27 返回 `slow`，而 LC 26 返回 `slow + 1`？

刷完这两题一定要把返回值差异彻底刻在脑子里，再也不靠猜：

| 对比项          | LC 26（初版闭区间写法）                   | LC 27（左闭右开写法）                |
| :-------------- | :---------------------------------------- | :----------------------------------- |
| **有效区间**    | 闭区间 **`[0, slow]`**                    | 左闭右开 **`[0, slow)`**             |
| **`slow` 含义** | 指向最后一个 **已确定的有效元素**         | 指向下一个 **待写入的空槽位置**      |
| **写入顺序**    | 先 `slow++`，再 `nums[slow] = nums[fast]` | 先 `nums[slow] = x`，再 `slow++`     |
| **返回长度**    | **`slow + 1`**（空数组需特判）            | **`slow`**（天然兼容空数组返回 `0`） |

---

## 五、三种方法复杂度总结

| 解法                     | 时间复杂度 | 空间复杂度 | 最坏赋值次数         | 保持原顺序 |
| :----------------------- | :--------- | :--------- | :------------------- | :--------- |
| 暴力遇 `val` 整体左移    | $O(n^2)$   | $O(1)$     | $O(n^2)$             | ✅         |
| **策略 A：同向快慢指针** | **$O(n)$** | **$O(1)$** | 等于保留元素个数     | ✅         |
| **策略 B：相向尾部补洞** | **$O(n)$** | **$O(1)$** | **等于被删元素个数** | ❌         |
