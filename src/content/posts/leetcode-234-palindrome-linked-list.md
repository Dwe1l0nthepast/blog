---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T10:20:00Z
title: "链表的回文结构（牛客 OR36 / LeetCode 234）：找中点 + 反转后半段「三板斧」与 Y 字形循环边界剖析"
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
  order: 6
description: 单链表综合实战名题！围绕牛客 OR36「链表的回文结构」（对应 LeetCode 234 回文链表），保留初版 O(n) 时间 O(1) 空间三板斧 AC 代码，深入图解不额外断链时反转后半段形成的「Y 字形拓扑」，讲透为什么比对阶段必须写 while (p2 != nullptr) 而绝不能写 while (p1 != nullptr)，并给出模块化抽取与返回前无损恢复原链表的面试满分规范版。
---

如果说前面刚刷过的 [LC 203](/blog/posts/leetcode-203-remove-linked-list-elements/)、[LC 876](/blog/posts/leetcode-876-middle-of-the-linked-list/)、[LC 21](/blog/posts/leetcode-21-merge-two-sorted-lists/) 和 [LC 86](/blog/posts/leetcode-86-partition-list/) 都是在逐项打磨单链表的基本功，那么今天这道经典面试真题——**牛客 OR36 链表的回文结构（对应 LeetCode 234. 回文链表）**——就是检验基本功融会贯通的绝佳「**三板斧组合拳**」！

题目直接卡死了最优复杂度要求：**时间复杂度 $O(n)$，额外空间复杂度 $O(1)$**。这也意味着靠数组或栈把节点存下来再倒着比的 $O(n)$ 空间解法通通不够格——我们必须在单链表上原地破局！

---

## 一、题目回顾与破题思路

### 1. 题目描述

对于一个链表，请设计一个 **时间复杂度为 $O(n)$、额外空间复杂度为 $O(1)$** 的算法，判断其是否为回文结构。给定一个链表的头指针 `A`，返回一个 `bool` 值，代表其是否为回文结构。

**测试样例：**

```text
输入：1 -> 2 -> 2 -> 1
输出：true

输入：1 -> 2 -> 3 -> 2 -> 1
输出：true

输入：1 -> 2
输出：false
```

### 2. 为什么单链表判断回文要祭出「三板斧」？

如果是数组或字符串，直接用左右两个下标 `left = 0`、`right = n - 1` 往中间靠拢就完事了。但单链表只有向后的 `next` 指针，**没有向前的 `prev` 指针**，根本没法从链表尾部往回走！

既然「不能倒着走」，那就 **直接把链表的后半段原地倒转过来**，让后半段的箭头全部朝向中间！于是自然形成经典的 **「三板斧」**：

1. **第一板斧（找中点，直接复用 [LC 876](/blog/posts/leetcode-876-middle-of-the-linked-list/)）**：快慢指针同起点出发，`while (fast && fast->next)`，找到中点 `slow`；
2. **第二板斧（原地反转后半段，LC 206 反转链表模板）**：用 `prev / cur / nextTemp` 三指针，从 `slow` 开始将后半条链表原地反转，得到反转后的新尾头 `prev`；
3. **第三板斧（首尾双指针同步比对）**：`p1` 从原头 `A` 出发，`p2` 从反转头 `prev` 出发，同步推进逐对比较 `p1->val == p2->val`！

下面这张图把三板斧演进、**不额外断链时形成的「Y 字形拓扑」** 以及两个最容易踩的深水区细节画得一目了然：

![链表的回文结构（牛客 OR36 / LC 234）：O(1) 空间三板斧与 Y 字形结构](../../assets/images/leetcode-234-palindrome-linked-list/three-step-palindrome-and-y-shape.svg)

---

## 二、代码实现：我的初版写法 vs 无损恢复原链表规范版

### 1. 我的初版写法（C++，已 AC）

```cpp
class PalindromeList {
public:
    bool chkPalindrome(ListNode* A) {
        if (A == nullptr || A->next == nullptr) {
            return true;
        }

        // 第一板斧：快慢指针找下中点
        ListNode* slow = A;
        ListNode* fast = A;
        while (fast != nullptr && fast->next != nullptr) {
            slow = slow->next;
            fast = fast->next->next;
        }

        // 第二板斧：从 slow 开始原地反转后半段链表
        ListNode* prev = nullptr;
        ListNode* cur = slow;
        while (cur != nullptr) {
            ListNode* nextTemp = cur->next;
            cur->next = prev;
            prev = cur;
            cur = nextTemp;
        }

        // 第三板斧：两头同步向中间比对（必须以 p2 != nullptr 为准！）
        ListNode* p1 = A;
        ListNode* p2 = prev;
        while (p2 != nullptr) {
            if (p1->val != p2->val) {
                return false;
            }
            p1 = p1->next;
            p2 = p2->next;
        }

        return true;
    }
};
```

> [!TIP]
> **给初版里的三个循环条件点个大大的赞：**
>
> 1. 找中点摸到了 `fast->next->next` → 精准写出 `while (fast != nullptr && fast->next != nullptr)`；
> 2. 反转链表要把每个节点处理完冲出链尾 → 精准写出 `while (cur != nullptr)`；
> 3. 比对阶段精准写出 **`while (p2 != nullptr)`** 而不是 `while (p1 != nullptr)`，直接躲开了本题最隐蔽的偶数链表空指针坑！

### 2. 面试满分规范版（模块化拆分 + 返回前无损恢复原链表）

如果在面试中写出初版代码，面试官几乎一定会顺着追问一句：**「你这个 `chkPalindrome` 本质上是个只读判断函数，但你把调用方传入的原链表改坏成了 Y 字形！能不能在返回前把它完好无损地恢复原状？」**

答案非常惊艳——**不需要多维护任何前驱指针，只需把比对结果存到 `bool isPal`，不要提前 `return false`，在返回前再对 `secondHalfHead` 调一次 `reverseList` 即可！**

为什么再翻一次就能自动严丝合缝地复原？因为我们在第一步 **从未断开前半段末尾节点指向 `slow` 的指针**！后半段 `1 -> 2(slow) -> nullptr` 再次反转后变回 `2(slow) -> 1 -> nullptr`，而前半段最后一个节点的 `next` 一直稳稳拉着 `slow`，整条链表瞬间奇迹般地还原成 `1 -> 2 -> 2 -> 1 -> nullptr`！

```cpp
// 牛客类名为 PalindromeList::chkPalindrome，LeetCode 234 类名为 Solution::isPalindrome
class Solution {
private:
    static ListNode* reverseList(ListNode* head) {
        ListNode* prev = nullptr;
        ListNode* cur = head;
        while (cur != nullptr) {
            ListNode* nextTemp = cur->next;
            cur->next = prev;
            prev = cur;
            cur = nextTemp;
        }
        return prev;
    }

public:
    bool isPalindrome(ListNode* head) {
        if (head == nullptr || head->next == nullptr) {
            return true;
        }

        // 1. 快慢指针定位下中点
        ListNode* slow = head;
        ListNode* fast = head;
        while (fast != nullptr && fast->next != nullptr) {
            slow = slow->next;
            fast = fast->next->next;
        }

        // 2. 原地反转后半段，记录反转后的头节点以便稍后复原
        ListNode* secondHalfHead = reverseList(slow);

        // 3. 同步比对（注意：先记结果再恢复链表，不要在中途直接 return false！）
        bool isPal = true;
        ListNode* p1 = head;
        ListNode* p2 = secondHalfHead;
        while (p2 != nullptr) {
            if (p1->val != p2->val) {
                isPal = false;
                break;
            }
            p1 = p1->next;
            p2 = p2->next;
        }

        // 4. 工程修养：再次反转后半段，无损还原调用方的原始链表结构
        reverseList(secondHalfHead);

        return isPal;
    }
};
```

---

## 三、深水区剖析：为什么第 3 步必须写 `while (p2)` 而绝不能写 `while (p1)`？

这是很多同学刷完这道题依然云里雾里的地方——不妨按奇偶长度各跑一次，一眼看穿 Y 字形结构的真相：

- **情况 A：偶数链表 `1 -> 2 -> 2 -> 1`（长度 $2k = 4$）**
  - 快慢指针停下时，`slow` 指向 **第 2 个 `2`**（下中点），而第 1 个 `2` 的 `next` 仍然指向这个 `slow`；
  - 反转后半段后，`slow`（第 2 个 `2`）的 `next` 被改成了 `nullptr`，末尾的 `1` 指向了 `slow`；
  - 此时内存里是一条 **左右不等长的 Y 字形链表**：
    - 左链 `p1`：`1 -> 2 -> 2(共享尾) -> nullptr`（**长度 $k + 1 = 3$**）；
    - 右链 `p2`：`1 -> 2(共享尾) -> nullptr`（**长度 $k = 2$**）。
  - 如果误写了 `while (p1 != nullptr)`：第 3 轮时 `p1` 走到了共享节点 `2`，而 `p2` 已经走到了 `nullptr`，执行 `p2->val` **当场空指针崩溃**！
  - 而写成 **`while (p2 != nullptr)`**：比对完 `(1, 1)` 与 `(2, 2)` 刚好两轮，右链 `p2` 率先抵达 `nullptr` 安全退出！

- **情况 B：奇数链表 `1 -> 2 -> 3 -> 2 -> 1`（长度 $2k + 1 = 5$）**
  - `slow` 停在正中心唯一的 `3` 上；
  - 反转后半段后，形成 **左右完全等长的对称 Y 字形**：
    - 左链 `p1`：`1 -> 2 -> 3(共享尾) -> nullptr`（长度 $3$）；
    - 右链 `p2`：`1 -> 2 -> 3(共享尾) -> nullptr`（长度 $3$）。
  - `while (p2 != nullptr)` 依次比较 `(1, 1)`、`(2, 2)`、`(3, 3)` 后两者同时抵达 `nullptr`，同样 100% 精准！

> [!IMPORTANT]
> **用「极小用例 0 / 1 / 2」快速验证**：
>
> - **0 / 1 个节点**：开头 `if (head == nullptr || head->next == nullptr) return true;` 直接拦截；
> - **2 个节点 `[1, 2]`**：`slow` 停在 `2`，反转后 `p1` 是 `1 -> 2 -> null`（长 2）、`p2` 是 `2 -> null`（长 1）。`while (p2)` 第 1 轮比对 `1 != 2` 立刻判定 `false`，复原后仍是 `1 -> 2 -> null`！

---

## 四、三种主流解法复杂度对比

| 解法                                     | 核心思路                                  | 时间复杂度 | 空间复杂度 | 评价                                  |
| :--------------------------------------- | :---------------------------------------- | :--------- | :--------- | :------------------------------------ |
| **1. 复制到数组 + 左右双指针**           | 把节点值拷进 `vector<int>` 再头尾夹逼     | $O(n)$     | $O(n)$     | 代码最简单，但不满足 $O(1)$ 空间要求  |
| **2. 辅助栈 / 递归逆序比对**             | 借栈或递归回溯从尾往头弹元素对比          | $O(n)$     | $O(n)$     | 依然占用 $O(n)$ 辅助空间或调用栈      |
| **3. 找中点 + 原地反转后半段（最优解）** | 快慢指针 + 原地反转 + 短链比对 + 恢复原链 | **$O(n)$** | **$O(1)$** | **时间空间双最优 · 面试满分标准解 ★** |
