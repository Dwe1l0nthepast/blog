---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T09:10:00Z
title: "链表分割（牛客 CM11 / LeetCode 86）：双虚拟头节点保序分流与「成环死循环」陷阱剖析"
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
  order: 4
description: 哨兵尾插法双子星之二！围绕牛客 CM11「链表分割」（对应 LeetCode 86 分隔链表），保留初版双哨兵 AC 代码并升级为栈上双哨兵零泄漏规范版，深入图解「一分二再合一」保序分流机制，重点拆解漏写 largeTail->next = nullptr 引发的成环死循环陷阱、三种空边界零特判证明以及相比无哨兵四指针写法的巨大优势。
---

上一篇刷完 [LeetCode 21. 合并两个有序链表](/blog/posts/leetcode-21-merge-two-sorted-lists/)，我们用「单个虚拟头节点 + 尾指针」干净利落地完成了 **「二合一」拉拉链归并**。

今天这道经典面试高频题——**牛客 CM11 链表分割（与 LeetCode 86. 分隔链表 完全同题）**，则是它的完美镜像：**「一分二，再合一」**！只需要把虚拟头节点从 1 个升级为 **2 个（`smallDummy` + `largeDummy`）**，就能在 $O(n)$ 时间、$O(1)$ 原地空间内，零特判地完成稳定保序分区。

---

## 一、题目回顾与核心洞察

### 1. 题目描述

现有一链表的头指针 `ListNode* pHead`，给一定值 `x`，编写一段代码将所有 **小于 `x`** 的结点排在 **其余结点（大于等于 `x`）** 之前，且 **不能改变原来的数据顺序**，返回重新排列后的链表的头指针。

**经典示例：**

```text
输入：head = [1, 4, 3, 2, 5, 2], x = 3
输出：[1, 2, 2, 4, 3, 5]
解释：
- 小于 3 的节点保持原相对顺序：1 -> 2 -> 2
- 大于等于 3 的节点保持原相对顺序：4 -> 3 -> 5
- 拼接在一起得到最终结果：1 -> 2 -> 2 -> 4 -> 3 -> 5
```

### 2. 核心破局：为什么单链表分区天然适合「双哨兵保序分流」？

如果这是一道数组题（类似快速排序的 `partition`），为了原地 $O(1)$ 空间往往需要左右指针交换元素，**很难在原地同时保持原有相对顺序（稳定性）**。

但单链表完全不一样！单链表调整节点顺序只需要改 `next` 指针，**零数据搬移**：

1. **搭两条独立轨道**：准备两个虚拟头节点 `smallDummy`（收集 `< x` 的节点）和 `largeDummy`（收集 `>= x` 的节点），各自配一个尾指针 `smallTail`、`largeTail`；
2. **单趟遍历保序尾插**：游标 `cur` 扫过原链表，遇到 `cur->val < x` 就尾插到小链表，否则尾插到大链表——因为是顺着原链表从头到尾依次追加，**两条子链内部的相对顺序天然 100% 保持**！
3. **两步收官（拼接 + 断尾封口）**：
   - 把大链表的真实头节点接到小链表尾部：`smallTail->next = largeDummy->next;`；
   - **最关键的一刀**：强制把大链表尾节点的 `next` 置空：`largeTail->next = nullptr;`！

下面这张图把「双轨分流 + 尾接封口」全过程，以及为什么 **漏写断尾会立刻成环死循环** 画得一清二楚：

![链表分割（牛客 CM11 / LC 86）：双虚拟头节点分流与成环陷阱](../../assets/images/leetcode-86-partition-list/dual-dummy-partition-and-cycle-trap.svg)

---

## 二、代码实现：我的初版写法 vs 栈上双哨兵规范版

### 1. 我的初版写法（C++ 牛客 AC，3ms / 600KB）

```cpp
class Partition {
public:
    ListNode* partition(ListNode* pHead, int x) {
        ListNode* smallDummy = new ListNode(0);
        ListNode* largeDummy = new ListNode(0);
        ListNode* smallTail = smallDummy;
        ListNode* largeTail = largeDummy;

        ListNode* cur = pHead;
        while (cur != nullptr) {
            if (cur->val < x) {
                smallTail->next = cur;
                smallTail = smallTail->next;
            } else {
                largeTail->next = cur;
                largeTail = largeTail->next;
            }
            cur = cur->next;
        }

        smallTail->next = largeDummy->next;
        largeTail->next = nullptr;

        return smallDummy->next;
    }
};
```

> [!TIP]
> **给初版代码点赞：**
>
> 1. 毫不犹豫直接祭出 `smallDummy` + `largeDummy` 双哨兵，避开了所有空链表和单边全空特判；
> 2. 精准写上了最容易漏掉的 **`largeTail->next = nullptr;`** 封口语句，牛客所有用例一次性 3ms 全绿通过！

### 2. 进阶规范版（栈上双哨兵，零堆分配零泄漏）

初版用 `new ListNode(0)` 在堆上申请了 2 个哨兵节点却未 `delete`，会造成轻微的哨兵节点内存泄漏。延续 [LC 203](/blog/posts/leetcode-203-remove-linked-list-elements/) 与 [LC 21](/blog/posts/leetcode-21-merge-two-sorted-lists/) 一贯的现代 C++ 习惯，直接改为 **栈上局部对象**，函数返回自动析构回收：

```cpp
// 牛客类名为 Partition，LeetCode 86 类名为 Solution（函数体完全通用）
class Solution {
public:
    ListNode* partition(ListNode* head, int x) {
        // 栈上构造双哨兵节点，零堆分配、彻底杜绝内存泄漏
        ListNode smallDummy(0);
        ListNode largeDummy(0);
        ListNode* smallTail = &smallDummy;
        ListNode* largeTail = &largeDummy;

        for (ListNode* cur = head; cur != nullptr; cur = cur->next) {
            if (cur->val < x) {
                smallTail->next = cur;
                smallTail = smallTail->next;
            } else {
                largeTail->next = cur;
                largeTail = largeTail->next;
            }
        }

        // 先封死大链表尾节点防成环，再将大链表拼接到小链表尾部
        largeTail->next = nullptr;
        smallTail->next = largeDummy.next;

        return smallDummy.next;
    }
};
```

---

## 三、深度解剖：为什么这道题 90% 的翻车都栽在最后两行？

### 1. 致命陷阱：漏写 `largeTail->next = nullptr;` 为什么会成环死循环？

很多人心里会犯嘀咕：「大链表最后一个节点不本来就该是链表末尾吗，干嘛多此一举置空？」

**大错特错！** 看看示例 `[1, 4, 3, 2, 5, 2], x = 3`：

- 在 **原链表** 中，最后一个大于等于 `3` 的节点是 `5`，它后面原本紧跟着一个小于 `3` 的节点 `2`——也就是说 **`5->next` 原本指向第 2 个 `2`**！
- 分流循环结束时：
  - `small` 链：`1 -> 2 -> 2`（`smallTail` 正是第 2 个 `2`）；
  - `large` 链：`4 -> 3 -> 5`（`largeTail` 是 `5`，而 **`5->next` 在循环里从未被改写过，依然指向第 2 个 `2`！**）；
- 执行 `smallTail->next = largeDummy.next;` 后，第 2 个 `2` 指向了 `4`；
- 如果此时漏写 `largeTail->next = nullptr;`，一条闭合死环 **`2 -> 4 -> 3 -> 5 -> 2 -> 4 -> ...`** 瞬间合龙！评测机在遍历输出结果时会立刻 **死循环超时（TLE）或爆内存（MLE）**！

**一句话记住**：**但凡原链表末尾节点被分进了 `small` 链，大链表尾节点 `largeTail` 的旧 `next` 就必定还指着小链表里的某个节点**，所以必须显式执行 `largeTail->next = nullptr;` 彻底斩断旧债！

### 2. 三种极端边界自洽检查（为什么一行 `if` 都不用加？）

双哨兵最爽的地方在于它像减震器一样吸收了所有极端边界：

| 极端场景                      | 循环结束后指针状态                                         | 拼接封口结果                                                       | 返回 `smallDummy.next` |
| :---------------------------- | :--------------------------------------------------------- | :----------------------------------------------------------------- | :--------------------- |
| **空链表 `head == nullptr`**  | `smallTail == &smallDummy`<br>`largeTail == &largeDummy`   | `largeDummy.next = nullptr`<br>`smallDummy.next = nullptr`         | `nullptr` ✅           |
| **全部节点 `< x`（大链空）**  | `largeDummy.next == nullptr`<br>`largeTail == &largeDummy` | `largeDummy.next = nullptr`<br>`smallTail->next = nullptr`         | 小链首节点 ✅          |
| **全部节点 `>= x`（小链空）** | `smallTail == &smallDummy`<br>`largeTail` 在大链真尾部     | `largeTail->next = nullptr`<br>`smallDummy.next = largeDummy.next` | 大链首节点 ✅          |

### 3. 反面衬托：如果不用双哨兵，代码会多难写？

假设坚持不用虚拟头节点，只用 `smallHead / smallTail / largeHead / largeTail` 四个裸指针：

- 每次尾插都要写 `if (smallHead == nullptr) { smallHead = smallTail = cur; } else { smallTail->next = cur; smallTail = cur; }`（大链同理再写一遍）；
- 拼接时必须特判 `if (smallHead == nullptr) return largeHead;`；
- 断尾时还得判 `if (largeTail != nullptr) largeTail->next = nullptr;`（否则大链为空时直接空指针崩溃！）。

对比之下，**双栈上虚拟头节点** 让代码直接砍掉一半行数，且把漏判空指针的风险压到了零！

---

## 四、复杂度分析与专栏串联

- **时间复杂度**：**$O(n)$**，仅对原链表做一次线性遍历，每个节点仅访问与改链 1 次；
- **空间复杂度**：**$O(1)$**，所有节点均为原地重连复用，栈上仅额外开辟了两个局部哨兵结构体与常数个指针变量。

回顾我们刚连刷的四道经典单链表题，其实全都在反复锤炼同一套「**链表内功心法**」：

- **[LC 203 移除链表元素](/blog/posts/leetcode-203-remove-linked-list-elements/)**：单哨兵统一删头与删中；
- **[LC 876 链表的中间结点](/blog/posts/leetcode-876-middle-of-the-linked-list/)**：快慢双指针单趟定位上下中点；
- **[LC 21 合并两个有序链表](/blog/posts/leetcode-21-merge-two-sorted-lists/)**：单哨兵尾插「二合一」+ $O(1)$ 尾接；
- **牛客 CM11 / LC 86 链表分割（本篇）**：双哨兵尾插「一分二再合一」+ 断尾防成环！
