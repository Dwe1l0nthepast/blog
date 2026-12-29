---
author: Dwe1l0nthepast
pubDatetime: 2026-12-27T05:40:00Z
title: "LeetCode 26. 删除有序数组中的重复项：快慢指针原地去重与「保留 k 项」通用模板"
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
  order: 2
description: 顺序表经典双指针三连之一！围绕 LeetCode 26（删除有序数组中的重复项），图解同向快慢指针的三段式循环不变量 [0..slow]，完整保留初版 AC 代码并给出防御性规范重构，进一步一行推广到「最多保留 k 个重复项」（LeetCode 80）的通用去重模板。
---

刚手写完 [《动态顺序表（SeqList）》](/blog/posts/ds-impl-01-dynamic-seqlist/)，最适合立刻刷一组 **顺序表原地修改经典题** 来巩固连续内存上的指针操作。这组经典的“顺序表双指针三连”分别是：

- **LeetCode 26. 删除有序数组中的重复项**（本篇）
- **LeetCode 27. 移除元素**
- **LeetCode 88. 合并两个有序数组**

---

## 一、题目回顾与核心洞察

### 1. 题目描述

给你一个按 **非递减顺序** 排列的整数数组 `nums`，请你 **原地** 删除重复出现的元素，使每个元素 **只出现一次**，返回删除后数组的新长度 `k`。元素的 **相对顺序** 应该保持一致。

**示例 1：**

```text
输入：nums = [1, 1, 2]
输出：2, nums = [1, 2, _]
解释：函数应该返回新长度 2，并且原数组 nums 的前两个元素被修改为 1, 2。不需要考虑数组中超出新长度后面的元素。
```

**示例 2：**

```text
输入：nums = [0, 0, 1, 1, 1, 2, 2, 3, 3, 4]
输出：5, nums = [0, 1, 2, 3, 4, _, _, _, _, _]
```

### 2. 破题关键：为什么不能遇到重复就调用 `SLErase`？

如果在顺序表里每遇到一个重复元素就做一次删除搬移（类似 `SLErase` 把后面元素全部左移一格），每删一次耗费 $O(n)$，最坏情况下（如全数组都是 `1`）总时间复杂度会退化到 **$O(n^2)$**！

借助题目给出的两个黄金条件：

1. **数组有序（非递减）** → 所有重复元素必然 **紧挨在一起**；
2. **不关心前 `k` 个之后的残留内容** → 根本不需要真的“删除并缩容”，只需用 **同向快慢指针** 把不重复的新元素依次 **覆写** 到数组前段即可！

下面这张图把三段式循环不变量、步进追踪和「保留 $k$ 项」通用推广一次讲透：

![LeetCode 26 快慢指针原地去重与保留 k 项通用模板](../../assets/images/leetcode-26-remove-duplicates/two-pointers-dedup.svg)

---

## 二、代码实现：我的初版写法 vs 进阶规范版

### 1. 我的初版写法（C++，已 AC）

```cpp
class Solution {
public:
    int removeDuplicates(vector<int>& nums) {
        int slow = 0;
        for (int fast = 1; fast < nums.size(); ++fast) {
            if (nums[slow] != nums[fast]) {
                slow++;
                nums[slow] = nums[fast];
            }
        }
        return slow + 1;
    }
};
```

这份初版代码非常干净利落，核心不变量 `[0..slow]` 清晰准确，直接 0ms 级别通过！

### 2. 进阶规范版（补齐空数组防线 + 消除多余自赋值）

```cpp
class Solution {
public:
    int removeDuplicates(vector<int>& nums) {
        // 防御性判空：即便本题约束 length >= 1，工程中若漏判空会错误返回 0 + 1 = 1
        if (nums.empty()) return 0;

        int slow = 0;
        const int n = static_cast<int>(nums.size());
        for (int fast = 1; fast < n; ++fast) {
            if (nums[fast] != nums[slow]) {
                ++slow;
                // 若前面未出现过重复（fast == slow），跳过无意义的自我赋值 nums[i] = nums[i]
                if (fast != slow) {
                    nums[slow] = nums[fast];
                }
            }
        }
        return slow + 1;
    }
};
```

> [!NOTE]
> **规范版改进了什么？**
>
> 1. **补齐空数组边界 `if (nums.empty()) return 0;`**：初版在 `nums` 为空时会直接跳过循环并返回 `slow + 1 = 1`（虽然 LeetCode 保证了 `1 <= nums.length`，但养成判空习惯能避免真实业务里的隐蔽 Bug）；
> 2. **消除有符号/无符号混比告警**：把 `nums.size()` 转为 `const int n`，避免 `int fast < size_t` 在 `-Wsign-compare` 下触发编译警告；
> 3. **跳过无意义的自我赋值**：当数组前段本身无重复时（如 `[1, 2, 3, 4, 5]`），`fast == slow`，加一句 `if (fast != slow)` 可以省掉无谓的写内存操作（对于大对象元素尤其划算）。

---

## 三、举一反三：一行推广到「最多保留 $k$ 个重复项」（LeetCode 80）

如果面试官顺着这道题追问：**「如果允许每个元素最多出现 2 次（LeetCode 80），甚至最多出现 $k$ 次，代码怎么改？」**

只要把有效区间改为 **左闭右开 `[0, write)`**（`write` 指向**下一个待写入的位置**），就会诞生一个惊人优雅的通用模板：

```cpp
// 通用模板：有序数组原地去重，允许每个元素最多保留 k 次
// k = 1 即 LeetCode 26；k = 2 即 LeetCode 80
int removeDuplicatesKeepK(vector<int>& nums, int k) {
    int write = 0;
    for (int x : nums) {
        if (write < k || nums[write - k] != x) {
            nums[write++] = x;
        }
    }
    return write;
}
```

**为什么 `nums[write - k] != x` 就能保证不超标？**
因为数组是有序的：如果新元素 `x` 等于已经写入的倒数第 `k` 个元素 `nums[write - k]`，由于单调非递减，夹在中间的 `nums[write - k .. write - 1]` 这 **整整 `k` 个元素必定全等于 `x`**，再写一次就会变成第 `k + 1` 个，必须跳过；反之只要 `nums[write - k] != x`，就可以安全写入！

> [!TIP]
> **顺手记清返回值差异（高频易混点）：**
>
> - 用 **闭区间 `[0, slow]`**（`slow` 初始化为 `0`，先 `++slow` 再写入）：最终有效长度为 **`slow + 1`**（需要单独判空）；
> - 用 **左闭右开 `[0, write)`**（`write` 初始化为 `0`，先写入再 `write++`）：最终有效长度直接就是 **`write`**（天然兼容空数组返回 `0`，与下一篇 [LeetCode 27. 移除元素](/blog/posts/leetcode-27-remove-element/) 的写法完全统一！）。

---

## 四、复杂度总结

| 方法                       | 时间复杂度 | 空间复杂度 | 说明                                 |
| :------------------------- | :--------- | :--------- | :----------------------------------- |
| 暴力遇到重复即调用删除挪动 | $O(n^2)$   | $O(1)$     | 每次删除都要整体左移后续元素，效率低 |
| 借助辅助数组去重再拷回     | $O(n)$     | $O(n)$     | 不满足题目「原地修改」要求           |
| **同向快慢指针（最优解）** | **$O(n)$** | **$O(1)$** | `fast` 仅单趟线性扫描，零额外空间    |
