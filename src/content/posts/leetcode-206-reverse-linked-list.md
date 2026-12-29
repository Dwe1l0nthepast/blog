---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T14:25:00Z
title: "LeetCode 206. 反转链表：三指针迭代「头插四步曲」与递归回溯断环深度图解"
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
  order: 5
description: 单链表面试出镜率第一的母题！围绕 LeetCode 206（反转链表），保留初版三指针迭代 AC 代码并从「原地倒转箭头」与「单链表头插法」双重视角拆解四步曲，用解引用反推法验证循环与返回值边界，同时深入图解递归解法的 head->next->next = head 回溯本质与漏断尾酿成双向死环的经典陷阱。
---

如果说整个单链表题库里只能挑出一道「**所有进阶链表题的共同地基**」，那一定是 **LeetCode 206. 反转链表（Reverse Linked List）**。在上一篇 [链表的回文结构（LC 234）](/blog/posts/leetcode-234-palindrome-linked-list/) 里我们已经把它当作「第二板斧」实战用过，今天专门把它拆出来精讲一遍——把 **三指针迭代法（$O(1)$ 空间）** 与 **递归回溯法（$O(n)$ 栈空间）** 彻底吃透。

---

## 一、题目回顾与核心视角

### 1. 题目描述

给你单链表的头节点 `head`，请你反转链表，并返回反转后的链表。

**示例 1：**

```text
输入：head = [1, 2, 3, 4, 5]
输出：[5, 4, 3, 2, 1]
```

**示例 2 / 3（边界用例）：**

```text
输入：head = [1, 2]  → 输出：[2, 1]
输入：head = []      → 输出：[]
```

**进阶挑战**：链表可以选用 **迭代** 或 **递归** 方式完成反转。你能否用两种方法解决这道题？

### 2. 双重直觉看透反转本质

反转链表不需要任何额外节点，只需要把原本「从左指向右」的所有 `next` 指针逐个掉转成「从右指向左」。理解它的三指针迭代写法，有两种同样直白的视角：

- **视角 A（原地掉转箭头四步曲）**：准备 `prev`（已反转区新头，初始 `nullptr`）和 `cur`（当前待反转节点，初始 `head`）。每轮先把后路 `nextTemp = cur->next` 抓牢，再把 `cur->next` 掰向 `prev`，最后 `prev` 与 `cur` 整体右移一格；
- **视角 B（本质就是「单链表头插法」！）**：回顾 [手写数据结构 #02](/blog/posts/ds-impl-02-singly-linked-list/) 里的 `SLTPushFront`——把 `prev` 当作一条初始为空的新链表头 `newHead`，遍历原链表时 **不断把原节点 `cur` 摘下来头插到 `newHead` 前面**（`cur->next = newHead; newHead = cur;`）。先插进去的 `1` 被不断压到队尾，最后插进去的 `5` 成为新头，天然完成倒序！

下面这张图把 **三指针迭代四步曲** 与 **递归回溯断环机制** 完整对照呈现：

![LeetCode 206 反转链表：三指针迭代四步曲 vs 递归回溯断环](../../assets/images/leetcode-206-reverse-linked-list/iterative-and-recursive-reverse.svg)

---

## 二、写法一：三指针迭代法（$O(n)$ 时间 · $O(1)$ 空间，面试首选）

### 1. 我的初版写法（C++，已 AC）

```cpp
class Solution {
public:
    ListNode* reverseList(ListNode* head) {
        ListNode* prev = nullptr;
        ListNode* cur = head;
        while (cur) {
            ListNode* next = cur->next;
            cur->next = prev;
            prev = cur;
            cur = next;
        }
        return prev;
    }
};
```

> [!TIP]
> **用刚总结的 [《链表循环条件完全指南》](/blog/posts/linked-list-loop-conditions-guide/) 现场验收初版代码：**
>
> - **解引用反推**：循环体里最远只摸了 `cur->next`（1 层解引用），且需要处理完最后一个节点冲出链尾 → 循环条件精准为 `while (cur)`；
> - **退出落位**：退出时 `cur == nullptr`，紧跟其后的 `prev` 恰好停在原链表最后一个节点（即反转后的新头） → 返回 `prev`；
> - **0 / 1 / 2 极小用例验收**：空表 `[]` 0 轮直接返回 `nullptr`；单节点 `[1]` 1 轮把 `1->next` 置空返回 `1`；双节点 `[1, 2]` 2 轮变成 `2 -> 1 -> nullptr` 返回 `2`，全部零特判通吃！

### 2. 进阶规范微调（避开 `std::next` 潜在命名遮蔽）

初版在算法逻辑上已经无可挑剔；如果要在 `using namespace std;` 环境下避免局部变量 `next` 与 `<iterator>` 中的 `std::next` 产生名称遮蔽或阅读混淆，习惯上会把临时指针命名为 `nextNode`（或 `nextTemp`）：

```cpp
class Solution {
public:
    ListNode* reverseList(ListNode* head) {
        ListNode* prev = nullptr;
        ListNode* cur = head;

        while (cur != nullptr) {
            ListNode* nextNode = cur->next; // ① 先抓牢后路，防断链失联
            cur->next = prev;               // ② 掉转箭头指向前驱
            prev = cur;                     // ③ prev 接班成为已反转区新头
            cur = nextNode;                 // ④ cur 跳向原先暂存的后继
        }
        return prev;
    }
};
```

---

## 三、写法二：递归反转法（自尾向头层层翻回）

理解递归反转链表，**千万不要陷入人肉展开 5 层调用栈的泥潭**，而是要学会「**信任递归契约**」：

> **契约**：假设 `reverseList(head->next)` 已经完美地把 `head` 后面整条子链表全部反转好了，并且把新头节点 `newHead`（也就是原链表末尾节点 `5`）一路透传返回给了我们。

此时在当前层 `head`（例如 `head = 2`，`head->next` 正是已反转子链的尾巴 `3`），我们只需做 **两件极其简单的事**：

1. **`head->next->next = head;`**：让原本的下一个节点 `3` 回头指向自己 `2`（完成这一步箭头倒转）；
2. **`head->next = nullptr;`**：把 `2` 原本指向 `3` 的旧箭头彻底切断！

```cpp
class Solution {
public:
    ListNode* reverseList(ListNode* head) {
        // 基准条件：空链表或仅剩 1 个节点，反转后就是它自己
        if (head == nullptr || head->next == nullptr) {
            return head;
        }

        // 1. 递去：先把 head 之后的子链全部反转，一路带回真正的新头 newHead
        ListNode* newHead = reverseList(head->next);

        // 2. 归来：让下游反指自己，并斩断旧指针防成环
        head->next->next = head;
        head->next = nullptr;

        return newHead;
    }
};
```

> [!WARNING]
> **递归版最致命的坑：为什么绝不能漏写 `head->next = nullptr;`？**
> 在中间层回溯时，虽然上层很快会覆写 `head->next`，但 **回到最外层原头节点 `1` 时，上面再也没有调用层去帮它改 `1->next` 了！**
> 如果漏写了 `head->next = nullptr;`，`2->next` 指向了 `1`，而 `1->next` 依然指着 `2`，瞬间形成 **`1 ⇄ 2` 双向死循环**！

---

## 四、高频踩坑自查清单

1. **迭代版漏存 `nextNode`**：直接写 `cur->next = prev; cur = cur->next;` → 第 1 步刚把 `cur->next` 改成 `prev`，第 2 步 `cur` 立刻倒退回 `prev`，后半条链永久失联；
2. **迭代版顺序写反**：把 `cur = nextNode;` 写在了 `prev = cur;` 之前 → `prev` 直接跳过了当前节点；
3. **迭代版返回 `cur` 而非 `prev`**：`while (cur)` 退出时 `cur` 必定是 `nullptr`，返回 `cur` 永远得到空链表；
4. **递归版漏判 `head == nullptr`**：若基准条件只写 `if (head->next == nullptr)`，遇到示例 3 空链表 `[]` 直接空指针崩溃（同样遵循「由近到远短路求值」铁律！）。

---

## 五、两种解法复杂度对比与衍生题族谱

| 解法                     | 时间复杂度 | 空间复杂度       | 栈溢出风险       | 推荐度                    |
| :----------------------- | :--------- | :--------------- | :--------------- | :------------------------ |
| **写法一：三指针迭代法** | **$O(n)$** | **$O(1)$**       | 无               | **面试 / 工程绝对首选 ★** |
| **写法二：递归回溯法**   | $O(n)$     | $O(n)$（调用栈） | 超长链表可能爆栈 | 必懂思路（训练递归思维）  |

掌握了 LC 206 这一块积木，后面一连串中等/困难链表高频题全都是它的直接衍生：

- **[LC 234 回文链表](/blog/posts/leetcode-234-palindrome-linked-list/)**：找中点 + 反转后半段 + 复原；
- **LC 92 反转链表 II**：用哨兵定位 `[left, right]` 区间，做局部反转后重接前后断口；
- **LC 25 K 个一组翻转链表**：把链表每 $K$ 个切成一段，反复调用本题反转函数再首尾串接！
