---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T10:55:00Z
title: "链表循环条件完全指南：别再硬背 cur 与 cur->next，用「解引用反推法」通杀所有链表题"
featured: false
draft: false
tags:
  - 数据结构
  - 算法
  - 链表
  - 双指针
  - C++
series:
  name: 数据结构与算法刷题
  group: 链表
  groupOrder: 2
  order: 7
description: 写链表题总在 while (cur)、while (cur->next) 与 while (cur && cur->next) 之间犹豫踩坑？本文彻底抛弃死记硬背，提出「先写循环体、按最远解引用层级反推条件」的防崩溃铁律，并从退出落位语义、10 道高频链表题全谱系（涵盖 LC 203/876/21/86/234/206/19/24/141/160）、0/1/2 极小用例验算法与栈上哨兵降维原则四个维度系统拆解。
---

连刷完 [LC 203 移除链表元素](/blog/posts/leetcode-203-remove-linked-list-elements/)、[LC 876 链表的中间结点](/blog/posts/leetcode-876-middle-of-the-linked-list/)、[LC 21 合并两个有序链表](/blog/posts/leetcode-21-merge-two-sorted-lists/)、[LC 86 链表分割](/blog/posts/leetcode-86-partition-list/) 与 [LC 234 回文链表](/blog/posts/leetcode-234-palindrome-linked-list/)，又手写了 [无头单向非循环链表](/blog/posts/ds-impl-02-singly-linked-list/) 后，几乎每个人都会冒出同一个高频痛点：

> **「思路明明全懂，可一落笔写 `while (...)` 就心里发虚——这里到底该写 `cur`、`cur->next`，还是 `cur && cur->next`？每次都像在猜盲盒！」**

其实，链表循环条件从来不是靠背出来的。你之所以觉得难控，唯一的原因是 **写代码的顺序反了**——大多数人习惯先盯着空括号 `while (___)` 硬想条件，却忘了循环条件本质上只是 **服务于循环体内存安全与退出落位的逻辑契约**。

这篇文章把这套 **「永远不用背、直接反推」的链表循环控制体系** 彻底讲透，覆盖几乎所有经典单链表题型。

## Table of contents

---

## 一、核心双视角：先保「不崩溃」，再定「停在哪儿」

任何一道链表题的 `while (...)` 条件，本质上都只在回答两个问题：

1. **安全底线（防空指针崩溃）**：循环体里 **最远摸到了哪一层 `->`**？
2. **退出落位（逻辑语义）**：循环结束那一刻，你想让指针 **冲出链表停在 `nullptr`**，还是 **稳稳刹在最后一个节点 / 前驱节点**？

下面这张总图把「解引用深度阶梯」与「退出落位双轨」浓缩到了一页纸上：

![链表循环条件反推总图：解引用深度阶梯与退出落位双视角](../../assets/images/linked-list-loop-guide/dereference-ladder-and-stop-positions.svg)

---

## 二、第一铁律：解引用层级反推法（彻底消灭空指针崩溃）

在 C/C++ 里，写下 `p->xxx` 等价于 `(*p).xxx`，前提是 `p` 绝不能为 `nullptr`。

因此，写链表循环的正确姿势是：**先把 `while (___)` 留空，先写完循环体，然后回头数你最远摸到了几层箭头 `->`——谁后面跟了 `->`，谁就必须在条件里被锁死非空！**

### 1. 解引用深度 4 级阶梯

| 解引用深度       | 循环体里最远摸到谁？                 | 必须保住谁非空？                      | 反推出的 `while` 条件                                        | 典型代表题                                                              |
| :--------------- | :----------------------------------- | :------------------------------------ | :----------------------------------------------------------- | :---------------------------------------------------------------------- |
| **1 层解引用**   | `cur->val` / `cur->next`             | `cur`                                 | **`while (cur != nullptr)`**                                 | `SLTPrint`、`SLTFind`、`SLTDestroy`、LC 206 反转、LC 86 分割            |
| **2 层解引用**   | `cur->next->val` / `cur->next->next` | `cur` **且** `cur->next`              | **默认 `while (cur && cur->next)`**                          | LC 876 找中点、LC 203 写法二、LC 141 环形链表判环                       |
| **2 层化简特例** | 同上，但 **100% 确信 `cur` 恒非空**  | 只需再保 `cur->next`                  | 可简写为 **`while (cur->next)`**                             | LC 203 写法一（`cur` 从 `dummy` 起步）、`SLTPushBack` 非空分支          |
| **3 层解引用**   | `cur->next->next->next`              | `cur`、`cur->next`、`cur->next->next` | **`while (cur->next && cur->next->next)`**（`cur` 恒非空时） | **LC 24 两两交换相邻节点**、上中点写法 `fast->next && fast->next->next` |
| **多指针并行**   | 同时摸 `l1->val` 与 `l2->val`        | 所有被解引用的指针                    | **`while (l1 && l2)`** 或按较短链 **`while (p2)`**           | LC 21 合并链表、LC 234 回文链表 Y 字形比对                              |

> [!IMPORTANT]
> **两条保命红线：**
>
> 1. **拿不准 `cur` 会不会为空时，多写一个 `cur &&` 永远是最稳的保险！**
> 2. **严守「由近到远」的短路求值顺序**：逻辑与 `&&` 从左往右求值，必须先写 `cur`，再写 `cur->next`，最后写 `cur->next->val`（例如 `while (head && head->val == val)`）。一旦反过来写成 `head->val == val && head`，遇到空链表立刻段错误崩溃！

### 2. 一个容易忽略的隐蔽坑：循环体内「二次前进」

有时候循环条件写了 `while (cur)`，看似只保了一层 `cur`，但如果在循环体内部把 `cur = cur->next;` 写了两次，第二次之前依然可能变空：

```cpp
// ❌ 隐蔽崩溃：虽然条件保了 cur 非空，但第 1 次前进后 cur 可能已变成 nullptr！
while (cur != nullptr) {
    cur = cur->next;
    int x = cur->val; // 若原本在尾节点，这里直接崩溃！
}
```

**解法依然遵循第一铁律**：只要本轮循环会连续走两步，本质就是摸到了 `cur->next->...`（2 层解引用），条件直接升格为 `while (cur && cur->next)`，或在第二次解引用前显式判空！

---

## 三、第二视角：五类经典「退出落位」语义全拆解

防崩溃只是及格线，决定代码正确与否的是 **退出循环那一刻，指针停在什么位置**。把所有单链表算法归类，退出落位一共就这 **5 种**：

### 1. 冲出链尾，停在 `nullptr`

- **典型条件**：`while (cur != nullptr)`
- **核心特征**：每个节点都要被处理一遍（包括最后一个节点），结束后不需要再回头访问尾节点。
- **常见场景**：遍历打印（`SLTPrint`）、按值查找（`SLTFind`）、销毁释放（`SLTDestroy`）、原地反转整条链表（LC 206）、双哨兵全量分流（[LC 86](/blog/posts/leetcode-86-partition-list/)）。

### 2. 稳稳刹在「最后一个真实节点」（尾节点）

- **典型条件**：`while (cur && cur->next)`（或确认 `cur` 非空时 `while (cur->next)`）
- **核心特征**：循环结束后还要利用 `cur->next = ...` 往尾巴后面接东西，绝不能让 `cur` 掉进 `nullptr`。
- **常见场景**：单链表尾插找尾（`SLTPushBack`）、站在前驱位置删除后继（[LC 203](/blog/posts/leetcode-203-remove-linked-list-elements/)）、删除倒数第 $N$ 个节点（LC 19：让 `fast` 先跑 $N$ 步，再同步跑到 `while (fast->next)` 停下，`slow` 恰好落在待删节点的前驱！）。

### 3. 停在「指定节点 `pos` 的前驱 `prev`」

- **典型条件**：`while (prev != nullptr && prev->next != pos)`
- **核心特征**：单链表没有回头路，想在 `pos` 之前插入或删除 `pos` 本身（如 [手写单链表 #02](/blog/posts/ds-impl-02-singly-linked-list/) 中的 `SLTInsert` / `SLTErase`），必须从头找前驱。
- **防崩关键**：一定要把 `prev != nullptr` 写在 `prev->next != pos` 前面！万一传入了一个不在当前链表里的非法 `pos`，循环会安全走到 `prev == nullptr` 退出并被拦截，绝不会空指针崩溃。

### 4. 「两指针相等即停」（`!=` 型循环，而非判空型！）

并非所有链表循环都在判 `nullptr`！有两道极经典的双指针题用的是 **指针地址比较**：

- **LC 160. 相交链表（浪漫相遇法）**：

  ```cpp
  ListNode* pA = headA;
  ListNode* pB = headB;
  while (pA != pB) {
      pA = (pA != nullptr) ? pA->next : headB;
      pB = (pB != nullptr) ? pB->next : headA;
  }
  return pA;
  ```

  **为什么两链表不相交时不会死循环？**
  设 A 长 $a$、B 长 $b$。两指针各自走完自己再换轨走对方，总步数都是 $a + b$——在第 $a + b$ 步结束时，`pA` 和 `pB` **同时变成 `nullptr`**，满足 `pA == pB` 瞬间退出并返回 `nullptr`！（注意：必须是 `pA != nullptr` 才跳去另一条链，千万不能写成 `pA->next != nullptr`，否则永不经过 `nullptr`，不相交时真的会死循环！）

- **LC 141. 环形链表（Floyd 判圈法）**：

  ```cpp
  ListNode* slow = head;
  ListNode* fast = head;
  while (fast != nullptr && fast->next != nullptr) {
      slow = slow->next;
      fast = fast->next->next;
      if (slow == fast) return true; // 必须在移动之后再判相遇！
  }
  return false;
  ```

  **为什么绝不能把条件写成 `while (slow != fast)`？**
  因为起点 `slow` 和 `fast` 都初始化为 `head`，一上来就相等，写成 `while (slow != fast)` 会 **一轮都不进直接跳过**！正确写法永远是先用 `while (fast && fast->next)` 保安全推进，在循环体内部移动完后再判 `if (slow == fast)`。

### 5. 「短链先空」或「计数归零」即停

- **合并两条有序链表（[LC 21](/blog/posts/leetcode-21-merge-two-sorted-lists/)）**：`while (list1 && list2)`——只要其中一条先空，立刻退出并用 `cur->next = list1 ? list1 : list2;` 一步 $O(1)$ 挂接剩余整链。
- **回文链表 Y 字形比对（[LC 234](/blog/posts/leetcode-234-palindrome-linked-list/)）**：`while (p2 != nullptr)`——偶数长度下未断链反转后，左链长 $k + 1$、右链 `p2` 长 $k$，必须以更短的 `p2` 为退出条件，写成 `while (p1)` 会在第 $k + 1$ 轮解引用空 `p2` 崩溃！
- **固定步数推进（LC 19 / LC 92 反转局部链表）**：`while (n-- && fast != nullptr)`——双保险防步数超长导致空指针越界。

---

## 四、进阶实战：用「解引用反推法」秒解 3 道高频易错题

光讲理论不过瘾，拿 3 道最容易在循环条件上栽跟头的经典题现场演示「先写循环体、再反推 `while`」的威力：

### 1. LC 24. 两两交换链表中的节点（3 层解引用反推示范）

假设我们要借助栈上哨兵 `dummy` 两两交换相邻节点 `first = cur->next` 和 `second = cur->next->next`：

- 先看循环体要干嘛：交换 `first` 和 `second`，需要把 `cur->next` 连向 `second`，把 `first->next` 连向 `second->next`（即 `cur->next->next->next`），再把 `second->next` 连向 `first`。
- 回头数箭头：我们解引用了 `cur->`、`first->`（即 `cur->next`）和 `second->`（即 `cur->next->next`）！
- `cur` 从 `&dummy` 出发且每轮跳到已确认非空的 `first`，恒非空 → **直接反推出唯一正确的循环条件：`while (cur->next && cur->next->next)`**！

```cpp
ListNode* swapPairs(ListNode* head) {
    ListNode dummy(0, head);
    ListNode* cur = &dummy;

    // 反推结果：需要同时存在第 1 个和第 2 个待交换节点
    while (cur->next != nullptr && cur->next->next != nullptr) {
        ListNode* first = cur->next;
        ListNode* second = first->next;

        first->next = second->next;
        second->next = first;
        cur->next = second;

        cur = first; // 前进到下一组待交换节点的前驱
    }
    return dummy.next;
}
```

### 2. LC 203. 移除链表元素（循环体内「互斥推进」铁律）

为什么删除节点时，`cur = cur->next` 必须写在 `else` 里，而绝不能写在 `if` 外面？

- **循环不变量**：`cur` 指向的必须永远是「已确认安全保留的节点」；
- 走 `if` 删掉了 `cur->next` 后，新接上来的 `cur->next` **尚未检查**，所以 `cur` 必须留在原地留待下轮复检；
- 只有走 `else` 确认 `cur->next` 安全保留后，才把 `cur` 推进一步（详见 [LC 203 连续删除陷阱图解](/blog/posts/leetcode-203-remove-linked-list-elements/)）。

### 3. LC 876 变体：偶数链表「下中点」vs「上中点」

同样写 `while (fast && fast->next)`，只改初始起跑线就能自由切换中点位置（详见 [LC 876 图解](/blog/posts/leetcode-876-middle-of-the-linked-list/)）：

- **下中点（LC 876 原题，`[1,2,3,4]` → `3`）**：`slow = head; fast = head;`（同步起跑，天然兼容空链表）；
- **上中点（LC 148 归并排序断链，`[1,2,3,4]` → `2`）**：`if (!head) return nullptr; slow = head; fast = head->next;`（让 `fast` 抢跑一步）。

---

## 五、10 道高频链表题循环条件全景速查表

| 题号 / 操作                   | 循环条件                                                                       | 退出时指针落位                               | 核心防错提醒                                        |
| :---------------------------- | :----------------------------------------------------------------------------- | :------------------------------------------- | :-------------------------------------------------- |
| **遍历 / 查找 / 销毁**        | `while (cur)`                                                                  | `cur == nullptr`                             | 销毁时先存 `next` 再 `free(cur)`                    |
| **LC 206 反转链表**           | `while (cur)`                                                                  | `cur == nullptr`，`prev` 为新头              | 必须先存 `nextTemp = cur->next`                     |
| **LC 86 链表分割**            | `while (cur)`                                                                  | `cur == nullptr`                             | 结束后务必 **`largeTail->next = nullptr`** 防成环   |
| **LC 203 移除元素（哨兵版）** | `while (cur->next)`                                                            | `cur` 停在最后保留节点                       | 删除走 `if` 不挪 `cur`，保留走 `else` 才挪          |
| **LC 203 移除元素（原链版）** | 阶段 1 `while (head && head->val == val)`<br>阶段 2 `while (cur && cur->next)` | 阶段 1 停在安全新头或空<br>阶段 2 停在尾节点 | 阶段 1 必须 `while` 非 `if`；阶段 2 不可省 `cur &&` |
| **LC 876 链表的中间结点**     | `while (fast && fast->next)`                                                   | 奇停尾、偶出界，`slow` 落中点                | 缺一不可且不可颠倒 `&&` 顺序                        |
| **LC 21 合并有序链表**        | `while (l1 && l2)`                                                             | 至少一条链为 `nullptr`                       | 退出后一句 `cur->next = l1 ? l1 : l2;` $O(1)$ 尾接  |
| **LC 234 回文链表比对**       | `while (p2)`                                                                   | 较短右链 `p2 == nullptr`                     | 偶数 Y 字形左长右短，绝不能写 `while (p1)`          |
| **LC 19 删除倒数第 N 个**     | `while (n--)` 后 `while (fast->next)`                                          | `fast` 停尾，`slow` 停待删前驱               | 加 `dummy` 后 `slow`/`fast` 同从 `&dummy` 出发最稳  |
| **LC 24 两两交换节点**        | `while (cur->next && cur->next->next)`                                         | 剩 0 个或 1 个节点停下                       | `cur` 从 `&dummy` 出发，每轮推进到 `first`          |
| **LC 141 环形链表判环**       | `while (fast && fast->next)`                                                   | 无环出界，有环在体内 `slow == fast`          | 绝不能写成 `while (slow != fast)`                   |
| **LC 160 相交链表**           | `while (pA != pB)`                                                             | 相交停交点，不相交同停 `nullptr`             | 换轨判断必须是 `pA != nullptr` 而非 `pA->next`      |

---

## 六、写完必做：「0 / 1 / 2 极小用例」10 秒验算法

很多同学写完链表代码，喜欢在草稿纸上画一条 `1 -> 2 -> 3 -> 4 -> 5 -> 6` 的长链表从头模拟到尾——既浪费时间，又容易在中间把自己绕晕。

**真正的老手只测 4 个微型用例**，10 秒就能暴露 99% 的循环条件和边界 Bug：

![写完代码先别提交：0 / 1 / 2 极小用例 10 秒验算法](../../assets/images/linked-list-loop-guide/zero-one-two-boundary-checklist.svg)

链表结构具有完全的局部归纳性——**只要 `0 / 1 / 2` 个节点加上「连删/尾命中」全部安然无恙，10 万个节点就绝不会出任何边界问题！**

---

## 七、降维打击：什么时候该无脑上「栈上虚拟头节点」？

最后再送一条能直接砍掉 80% 循环边界烦恼的架构准则：

- **纯只读探测题**（查找、找中点 LC 876、判环 LC 141、求相交 LC 160）→ 不改指针指向，不需要哨兵；
- **任何可能改变头节点或重拼链表的题**（删元素 LC 203、合并 LC 21、分割 LC 86、删倒数第 N 个 LC 19、两两交换 LC 24）→ **第一行直接写 `ListNode dummy(0, head);`（栈上对象）！**

它同时带来三重降维红利：

1. **消灭 `cur` 判空焦虑**：`cur = &dummy` 从出生起就绝不可能为空；
2. **消灭头节点特判**：原来的 `head` 立刻退化成普通后继节点，不用拆出难看的双阶段 `while`；
3. **零堆分配、零内存泄漏**：栈上对象随函数返回自动销毁，既不需要 `delete`，也不会踩 `delete dummy; return dummy->next;` 的 Use-After-Free 雷区（底层原理可回看 [单链表一级指针与二级指针彻底讲透](/blog/posts/c-linked-list-single-vs-double-pointer/)）。

---

## 八、考场提交前 15 秒自检口诀

下次在 LeetCode 或面试白板点下「提交」前，按顺序默念这四句，基本可以告别绝大多数链表低级 Bug：

1. **先写体、再数箭**：循环体最远摸到几层 `->`，`while` 就由近到远锁死几层非空；
2. **定落位、守不变**：想扫全表用 `while (cur)`，想刹尾节点/前驱用 `while (cur && cur->next)`；删节点不挪前驱，保留才挪；
3. **改头必上栈哨兵**：`ListNode dummy(0, head);`，不 `new` 不漏内存，返回 `dummy.next`；
4. **0 / 1 / 2 过一遍**：脑内秒跑空表、单节点、双节点和尾节点改链（别忘了防成环断尾！）。
