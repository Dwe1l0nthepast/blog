---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T06:15:00Z
title: "LeetCode 203. 移除链表元素：虚拟头节点 vs 原链表直接删除双解法精讲"
featured: false
draft: false
tags:
  - 数据结构
  - 算法
  - 链表
  - C++
  - LeetCode
series:
  name: 数据结构与算法刷题
  group: 链表
  groupOrder: 2
  order: 1
description: 链表刷题开篇第一题！围绕 LeetCode 203（移除链表元素），完整呈现并对比「虚拟头节点（Dummy Head）」与「原链表分阶段直接删除」两种 O(n) 经典 C++ 写法，保留初版 AC 代码并给出栈上哨兵与主动释放内存的工程规范版，彻底讲清连续删节点不移动 cur、while (head) 内嵌 if 死循环、短路判空顺序等五大高频踩坑。
---

刷完顺序表双指针三连（其中数组版的「移除元素」正是 [LeetCode 27. 移除元素](/blog/posts/leetcode-27-remove-element/)），并彻底啃透了 [单链表一级指针与二级指针](/blog/posts/c-linked-list-single-vs-double-pointer/) 的底层内存模型，现在正式进入 **《数据结构与算法刷题》** 的 **单链表篇章**！

开篇第一题就是最经典的链表入门标杆：**LeetCode 203. 移除链表元素（Remove Linked List Elements）**。它把单链表删除操作最核心的痛点——**「头节点没有前驱」**——直接摆在台面上，也顺理成章引出了链表刷题中最常用的 **两种经典写法**：

1. **写法一：虚拟头节点法（Dummy Head / 哨兵节点）** —— 统一全链表删除逻辑；
2. **写法二：直接操作原链表（分阶段处理）** —— 先剥离旧头节点，再清理后续节点。

---

## 一、题目回顾与核心痛点

### 1. 题目描述

给你一个链表的头节点 `head` 和一个整数 `val`，请你删除链表中所有满足 `Node.val == val` 的节点，并返回 **新的头节点**。

**示例 1（中间节点 + 尾节点删除）：**

```text
输入：head = [1, 2, 6, 3, 4, 5, 6], val = 6
输出：[1, 2, 3, 4, 5]
```

**示例 2（空链表边界）：**

```text
输入：head = [], val = 1
输出：[]
```

**示例 3（连续头节点命中、整表删空边界）：**

```text
输入：head = [7, 7, 7, 7], val = 7
输出：[]
```

**数据范围与节点定义：**

- 链表中的节点数目在范围 $[0, 10^4]$ 内
- $1 \le \text{Node.val} \le 50$，$0 \le \text{val} \le 50$

```cpp
struct ListNode {
    int val;
    ListNode *next;
    ListNode() : val(0), next(nullptr) {}
    ListNode(int x) : val(x), next(nullptr) {}
    ListNode(int x, ListNode *next) : val(x), next(next) {}
};
```

### 2. 为什么单链表删除会分出「两种流派」？

在单链表中，想把某个目标节点 `target` 从链条里摘除，只需把它的 **前驱节点 `cur`** 的 `next` 指针跨过去：

```cpp
cur->next = cur->next->next;
```

整个断链重连只耗费 $O(1)$ 时间，不像数组删除那样需要搬移后续元素。但这里藏着一个绕不开的前提：**你必须先站在被删节点的「前驱」位置上！**

- **中间节点和尾节点**：前面都有前驱节点，直接改 `cur->next` 即可；
- **唯独头节点 `head`**：它前面什么也没有！一旦 `head->val == val`，就没法用 `cur->next = ...` 绕过它，只能通过修改 `head = head->next` 来换头。

正是为了解决 **「头节点无前驱」** 这一结构不对称，自然衍生出了两种经典写法——下面这张图把两者的指针走向与边界处理一次对比清楚：

![LeetCode 203 移除链表元素：虚拟头节点 vs 原链表直接删除对比](../../assets/images/leetcode-203-remove-linked-list-elements/two-methods-comparison.svg)

---

## 二、写法一：虚拟头节点法（Dummy Head，统一逻辑首选）

### 1. 核心思路

既然痛点是「头节点没有前驱」，那就 **人为在 `head` 前面垫一个不存有效数据的假节点 `dummy`**，让 `dummy->next = head`！

这么轻轻一垫，立刻带来三重爽感：

1. **消除一切特殊情况**：原来的头节点 `head` 瞬间变成了 `dummy` 的普通后继节点，头删、中删、尾删全部统一成同一句 `cur->next = cur->next->next`；
2. **`cur` 永远不可能为空**：游标 `cur` 从 `dummy` 出发，且只在确认 `cur->next` 非空且安全时才会前进一步，因此循环条件只需写极其干净的 `while (cur->next)`；
3. **空链表与全删空天然兼容**：哪怕 `head == nullptr`，或像示例 3 `[7, 7, 7, 7]` 整条链表被删得干干净净，`dummy->next` 也会自动指向 `nullptr`，直接返回即可！

### 2. 我的初版写法（C++，已 AC）

```cpp
class Solution {
public:
    ListNode* removeElements(ListNode* head, int val) {
        ListNode* dummy = new ListNode(0);
        dummy->next = head;
        ListNode* cur = dummy;
        while (cur->next) {
            if (cur->next->val == val) {
                cur->next = cur->next->next;
            } else {
                cur = cur->next;
            }
        }
        return dummy->next;
    }
};
```

这份初版写法逻辑非常清晰、零多余分支，直接在 LeetCode 上一次 AC！

### 3. 进阶规范版（栈上哨兵 + 主动释放节点内存）

从 C++ 工程内存安全角度审视，初版有两个可以进一步打磨的细节：

1. `new ListNode(0)` 在堆上申请了 `dummy`，函数结束直接 `return dummy->next;` 会让 `dummy` 自身 **内存泄漏**；其实直接利用构造函数在 **栈上** 创建 `ListNode dummy(0, head);`，函数返回时由编译器自动销毁，零堆分配、零泄漏！
2. 摘除匹配节点时顺手用临时指针接住并 `delete del;`，避免被移出链表的堆节点变成孤儿内存。

```cpp
class Solution {
public:
    ListNode* removeElements(ListNode* head, int val) {
        // 栈上构造虚拟头节点，无需 new/delete，天然杜绝 dummy 内存泄漏
        ListNode dummy(0, head);
        ListNode* cur = &dummy;

        while (cur->next != nullptr) {
            if (cur->next->val == val) {
                ListNode* del = cur->next;
                cur->next = del->next;
                delete del; // 释放被摘除节点的堆内存
            } else {
                cur = cur->next;
            }
        }
        return dummy.next;
    }
};
```

> [!WARNING]
> **如果你习惯用 `new` 创建 `dummy`，千万别踩「释放后使用（Use-After-Free）」的坑！**
>
> 错误示范：
>
> ```cpp
> delete dummy;
> return dummy->next; // ❌ 未定义行为！dummy 已被释放，绝不能再解引用
> ```
>
> 若一定要堆上分配，必须先暂存 `ListNode* newHead = dummy->next;`，再 `delete dummy;`，最后 `return newHead;`。而直接写 **栈上对象 `ListNode dummy(0, head);`** 可以从根源上消灭这个 Bug，代码还更短！

---

## 三、写法二：直接操作原链表（不借哨兵，分阶段删除）

### 1. 核心思路

如果不创建任何辅助节点，正面硬刚「头节点无前驱」，就把整条链表的清理清晰地拆成 **两个阶段**：

- **阶段 1（剥离命中的旧头节点）**：只要当前 `head` 不为空且 `head->val == val`，就不断把 `head` 往后挪一格（`head = head->next`）。这个 `while` 循环结束时，只剩两种可能：
  - 整条链表全被删空了，此时 `head == nullptr`；
  - 找到了第一个不需要删除的节点，它就是最终的 **安全新头节点 `head`**！
- **阶段 2（清理新头之后的节点）**：既然 `head` 要么为空、要么确定保留，就令 `cur = head`，在 `while (cur && cur->next)` 里复用和写法一完全相同的「前驱删后继」逻辑扫到链尾即可。

### 2. 我的初版写法（C++，已 AC）

```cpp
class Solution {
public:
    ListNode* removeElements(ListNode* head, int val) {
        while (head && head->val == val) {
            head = head->next;
        }
        ListNode* cur = head;
        while (cur && cur->next) {
            if (cur->next->val == val) {
                cur->next = cur->next->next;
            } else {
                cur = cur->next;
            }
        }
        return head;
    }
};
```

> [!TIP]
> **给初版写法二的两个细节点赞：**
>
> 1. 阶段 1 正确使用了 `while` 而不是 `if`，完美顶住了 `[7, 7, 7, 7]` 这种连续删头的用例；
> 2. 阶段 2 精准写出了 `while (cur && cur->next)`，比写法一多出来的那个 `cur &&` 恰好兜住了「原链表为空」和「阶段 1 把整条链表删空」两种边界！

### 3. 进阶规范版（补齐节点内存释放）

```cpp
class Solution {
public:
    ListNode* removeElements(ListNode* head, int val) {
        // 阶段 1：循环剥离所有位于头部的目标节点（必须用 while）
        while (head != nullptr && head->val == val) {
            ListNode* del = head;
            head = head->next;
            delete del;
        }

        // 阶段 2：此时 head 要么为 nullptr，要么已是确定保留的新头节点
        ListNode* cur = head;
        while (cur != nullptr && cur->next != nullptr) {
            if (cur->next->val == val) {
                ListNode* del = cur->next;
                cur->next = del->next;
                delete del;
            } else {
                cur = cur->next;
            }
        }
        return head;
    }
};
```

> [!NOTE]
> **刷题时要不要写 `delete del`？**
> 在 LeetCode C++ 评测环境中，输入链表节点由评测机统一 `new` 出来，摘除后手动 `delete del` 既能正常 AC，也能避免内存泄漏；省略 `delete` 同样可以 AC（因为每次运行结束进程退出，操作系统会统一回收内存）。**面试手写 C++ 代码时，主动加上 `delete del` 并提一句防内存泄漏，往往是极佳的加分项。**

---

## 四、高频踩坑解剖：五个最容易写错的细节

这道题看似是「简单」难度，但几乎每个新手第一次手写时都会在以下五个细节里栽跟头。

### 1. 头号大坑：删完节点后，把 `cur = cur->next` 写在了 `if` 外面

如果把循环体不小心写成了下面这样：

```cpp
// ❌ 错误写法：遇到相邻两个目标值（如 [1, 6, 6, 3], val = 6）必定漏删！
while (cur->next) {
    if (cur->next->val == val) {
        cur->next = cur->next->next;
    }
    cur = cur->next; // 无论删没删都强行前进！
}
```

看看下面这张步进对比图，一秒就能看明白为什么会漏删第二个 `6`：

![连续删除陷阱：为什么删完 cur->next 后 cur 必须留在原地](../../assets/images/leetcode-203-remove-linked-list-elements/consecutive-delete-pitfall.svg)

**核心循环不变量**：`cur` 指向的节点，**必须始终是「已经确认安全保留的节点」**！

- 走 **`if`（删除）** 分支时，原来 `cur->next` 被摘掉了，换上来的新 `cur->next` **根本还没检查过**，所以 `cur` 必须留在原地，留给下一轮循环复查；
- 只有走 **`else`（不删除）** 分支时，才证明当前的 `cur->next` 确认不等于 `val`，可以放心把 `cur` 移上去！

### 2. 写法二阶段 1 把 `while` 误写成 `if`

遇到示例 3 `head = [7, 7, 7, 7], val = 7` 或 `[7, 7, 1], val = 7` 时：

- 写成 `if (head && head->val == val)` 只会剥掉第 1 个 `7`，第 2 个 `7` 成了新的 `head`；
- 紧接着阶段 2 从 `cur = head` 开始，只检查 `cur->next` 而 **再也不检查 `head` 自身**，于是第 2 个 `7` 就永久漏网了！

### 3. 写法二阶段 1 把判等写进 `while (head)` 内部却漏了 `else break`（直觉陷阱与死循环）

手写阶段 1 时，很多人的第一反应并不是把两个条件拼在 `while` 括号里，而是习惯把 `while` 当成「防越界外框」、把业务逻辑放进循环体里判断，从而写出下面这段代码：

```cpp
// ❌ 错误写法：只要第一个节点不等于 val，立刻陷入死循环（TLE）！
while (head) {
    if (head->val == val) {
        head = head->next;
    }
    // 缺少 else：条件不成立时原地踏步，既不移动 head 也不跳出！
}
```

**为什么会超时（死循环）？** 用题目示例推演就能看穿：

- **示例 1（`head = [1, 2, 6, 3, 4, 5, 6], val = 6`）**：一开始 `head` 指向 `1`（非空），进入 `while (head)`；判断 `1 == 6` 为假，什么也不做；下一轮回到 `while (head)` 时 `head` 依然指向 `1` —— 陷入 **无限死循环**。
- **示例 2 / 示例 3（`[]` 或 `[7, 7, 7, 7], val = 7`）**：这段代码反而能正常结束，因为只有当链表原本为空或 **所有节点全等于 `val`** 时，`head` 才会一路删到 `nullptr` 退出循环。

**深入追问：为什么顺着同一套直觉写，阶段 2 没出事，阶段 1 却死循环了？**

把两个 `while` 并排对比，就能看清两类循环的本质差异：

| 对比维度                    | 阶段 1（跳过前缀型）                                    | 阶段 2（遍历型）                                           |
| :-------------------------- | :------------------------------------------------------ | :--------------------------------------------------------- |
| **循环目标**                | 只清理开头连续的 `val`，**遇到第一个保留节点立刻停下**  | 从新头一路扫到链尾，每个后继都要检查                       |
| **`if` 成立（需要删除）**   | `head = head->next`（推进 1 步）                        | `cur->next = cur->next->next`（剩余链表变短 1 格，有推进） |
| **`if` 不成立（需要保留）** | 不能再移动 `head`（否则丢掉新头），**必须立刻 `break`** | `cur = cur->next`（游标前进 1 格，有推进）                 |

这背后是一条极其通用的 **循环推进铁律**：在 `while` 循环中，**循环体内的每一条分支都必须让循环朝着「终止」推进一步**（要么更新循环依赖的状态或指针，要么直接 `break` / `return`）。

因此完全不必强行违背直觉——如果习惯把 `if` 写在循环体里，只要补全 `else break` 就完全正确；而把条件提到 `while` 括号里，本质上只是它的 **等价简写**：

```cpp
// ✅ 写法 A：顺着直觉写，补上 else break（清晰且安全）
while (head != nullptr) {
    if (head->val == val) {
        head = head->next;
    } else {
        break; // 遇到第一个不等于 val 的节点，删头任务结束，立刻退出
    }
}

// ✅ 写法 B：等价简写（利用 && 短路求值合并条件）
while (head != nullptr && head->val == val) {
    head = head->next;
}
```

> [!TIP]
> **一条防死循环的自检口诀**：以后只要在 `while` 里写出了 **没有 `else` 的单独 `if`**，立刻停下来问自己一句 —— **「如果这个 `if` 不成立，循环条件里的变量会变吗？会跳出吗？」** 若既不变又不跳出，100% 是死循环；而一旦发现该补 `else break`，往往就能顺手把它化简成更干净的 `while (A && B)`。

### 4. 写法二阶段 2 漏判 `cur` 非空，只写了 `while (cur->next)`

对比两种写法的循环条件，就能立刻体会哨兵节点的威力：

| 场景                             | 写法一（虚拟头节点）     | 写法二（原链表阶段 2）                              |
| :------------------------------- | :----------------------- | :-------------------------------------------------- |
| **`cur` 初始值**                 | `&dummy`（**绝对非空**） | `head`（**可能为 `nullptr`**！）                    |
| **安全循环条件**                 | `while (cur->next)` 即可 | **必须写** `while (cur && cur->next)`               |
| **若误写为 `while (cur->next)`** | 完全安全 ✅              | 遇到 `[]` 或 `[7, 7, 7, 7]` 直接空指针解引用崩溃 ❌ |

同时注意 **逻辑与 `&&` 的短路求值顺序**：必须先判空再解引用（`head && head->val == val`、`cur && cur->next`），绝不能反过来写成 `head->val == val && head`！

### 5. 堆上 `new` 了 `dummy` 导致泄漏或释放后访问

如第二节所述，在 C++ 中优先使用 **栈上哨兵 `ListNode dummy(0, head);`**，既无需操心 `delete dummy` 的时机，也不产生额外堆内存开销。

---

## 五、两种写法全方位对比与知识串联

### 1. 两种写法综合对比

| 对比维度              | 写法一：虚拟头节点（Dummy Head）    | 写法二：直接操作原链表（分阶段）    |
| :-------------------- | :---------------------------------- | :---------------------------------- |
| **时间复杂度**        | **$O(n)$**（每个节点恰好访问 1 次） | **$O(n)$**（每个节点恰好访问 1 次） |
| **空间复杂度**        | **$O(1)$**（仅多 1 个栈上局部节点） | **$O(1)$**（严格零额外节点）        |
| **头节点处理**        | 统一纳入主循环，零特判              | 需单独用 `while` 阶段 1 剥离        |
| **空表 / 全删空边界** | 天然免疫，不易出错                  | 阶段 2 须牢记 `cur && cur->next`    |
| **实战推荐度**        | **面试 / 竞赛首选 ★**               | **必写基本功**（极佳的边界训练）    |

### 2. 与前两篇笔记的底层呼应

把这道题放回整个知识体系里看，你会发现前面学的两篇内容在这里严丝合缝地扣上了：

- **呼应 [《单链表一级指针与二级指针彻底讲透》](/blog/posts/c-linked-list-single-vs-double-pointer/)**：
  留意 LeetCode 203 的函数签名 `ListNode* removeElements(ListNode* head, int val)`——删除头节点明明会改变链表头，为什么它只传了一级指针 `ListNode* head` 而没传 `ListNode**`？正是我们上一篇总结的 **两大绕开二级指针方案同时登场**：
  - **对外接口**：采用「**返回值带回新头指针**」，由调用方接收新 `head`；
  - **对内实现（写法一）**：临时架设一个 **局部哨兵节点 `dummy`**，把全部删头操作降维成改 `cur->next`，整段代码行云流水！
- **呼应 [《LeetCode 27. 移除元素》](/blog/posts/leetcode-27-remove-element/)**：
  同样是「移除所有等于 `val` 的元素」：
  - **数组版（LC 27）**：连续内存无法 $O(1)$ 摘除，必须用 **双指针原地覆写** 避免 $O(n^2)$ 挪动；
  - **链表版（LC 203）**：节点散落在堆上，只需修改前驱的 `next` 即可 $O(1)$ 断链，核心难点从「如何减少搬移」变成了「**如何优雅处理无前驱的头节点，以及连续删除时守住循环不变量**」。

以后遇到任何 **可能改变链表头节点** 的题目（如反转链表、合并两个有序链表、删除倒数第 $N$ 个节点、两两交换节点），第一反应请立刻祭出 **栈上虚拟头节点 `ListNode dummy(0, head);`**，边界 Bug 直接减少 80%！
