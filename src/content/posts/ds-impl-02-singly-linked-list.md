---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T06:25:00Z
title: "手写数据结构 #02：无头单向非循环链表（SList）的完整 C 实现与工程级重构"
featured: false
draft: false
tags:
  - 数据结构
  - C语言
  - 链表
  - 指针
  - 内存管理
series:
  name: 数据结构手写实现
  order: 2
description: 《数据结构手写实现》专栏第 2 篇！承接动态顺序表，从零手写 C 语言无头单向非循环链表（SList），完整保留初版 SList.h / SList.c 全部核心接口，深入图解堆区零散内存布局、指针重连「先连后断」铁律以及 pos 前插与后插的复杂度分野，并逐条拆解向工程规范版重构的 8 项关键改进（防无效 pos 越界崩溃、拆穿 SLTErase 局部置空假象、static 封装、bool 错误返回与 const 语义分层）。
---

上一篇 [手写数据结构 #01：动态顺序表（SeqList）](/blog/posts/ds-impl-01-dynamic-seqlist/) 的结尾，我们总结了顺序表的两大天然短板：**头部/中部增删需要 $O(n)$ 搬移元素**，以及 **2 倍扩容带来的偶发拷贝与空间闲置**。

本篇作为 **《数据结构手写实现》** 专栏第 2 篇，正式迈入链表世界——从零手写 C 语言 **无头单向非循环链表（Singly Linked List，`SList`）**。虽然它结构极其朴素，但几乎是所有数据结构面试题、LeetCode 链表题（例如刚刷过的 [LeetCode 203. 移除链表元素](/blog/posts/leetcode-203-remove-linked-list-elements/)）以及哈希桶拉链法的核心骨架。

---

## 一、核心设计：内存布局与自引用结构体

### 1. 什么叫「无头单向非循环」？

链表按「带头/无头」「单向/双向」「循环/非循环」组合共有 8 种形态，本篇实现的是最基础、也最考验指针基本功的一种：

- **无头（不带哨兵头节点）**：外部指针 `plist` 直接指向第一个有效节点，空链表时 `plist == NULL`；
- **单向**：每个节点只保存指向下一个节点的指针 `next`，只能从前往后遍历，无法回头；
- **非循环**：最后一个节点的 `next` 明确置为 `NULL`，作为遍历终止标志。

结构体定义非常精炼：

```c
typedef int SLTDataType;

typedef struct SListNode {
    SLTDataType data;
    struct SListNode* next; // 注意：这里不能写成 SLTNode* next！
} SLTNode;
```

> [!NOTE]
> **经典 C 语言细节：为什么结构体内部必须写 `struct SListNode* next`？**
> 因为 `typedef` 别名 `SLTNode` 要等整条声明语句执行到结尾的分号 `;` 之后才正式生效。在结构体大括号 `{ ... }` 内部，编译器只认得结构体标签 `struct SListNode`，还不认识 `SLTNode`。

### 2. 栈区头指针与堆区零散节点的真实内存分布

与动态顺序表「一次性 `realloc` 申请一大块连续数组」截然不同，单链表采用 **「按需 `malloc` 单个节点 + 地址串联」** 的策略——**逻辑上线性相邻，物理上零散分布在堆区各处**：

![无头单向非循环链表内存布局与顺序表对比](../../assets/images/slist-implementation/slist-memory-layout-vs-seqlist.svg)

至于为什么 `SLTPushBack` / `SLTPushFront` 等可能修改外部 `plist` 的接口必须传二级指针 `SLTNode**`，而 `SLTPrint` / `SLTInsertAfter` 只需传一级指针 `SLTNode*`——此前已经单独写过一篇深度图解 [《单链表指针彻底讲透：为什么非空尾插传一级指针能成功，以及何时必须用二级指针》](/blog/posts/c-linked-list-single-vs-double-pointer/)，本篇聚焦于完整接口实现与工程重构细节。

---

## 二、我的初版完整实现（原样保留 + 亮点点评）

先完整保留亲手写出的初版 `SList.h` 和 `SList.c`（包含用于对照教学的 `SLTPushBack_Wrong`）：

### 1. 初版 `SList.h`

```c title="SList.h (初版)"
#pragma once
#include <stdio.h>
#include <stdlib.h>
#include <assert.h>

typedef int SLTDataType;
typedef struct SListNode {
    SLTDataType data;
    struct SListNode* next;
} SLTNode;

SLTNode* SLTbuyNode(SLTDataType x);
void SLTPushBack(SLTNode** pphead, SLTDataType x);
void SLTPushBack_Wrong(SLTNode* phead, SLTDataType x);
void SLTPushFront(SLTNode** pphead, SLTDataType x);
void SLTPopBack(SLTNode** pphead);
void SLTPopFront(SLTNode** pphead);

SLTNode* SLTFind(SLTNode* phead, SLTDataType x);
void SLTInsert(SLTNode** pphead, SLTNode* pos, SLTDataType x);
void SLTErase(SLTNode** pphead, SLTNode* pos);
void SLTPrint(SLTNode* phead);
void SLTDestroy(SLTNode** pphead);
void SLTInsertAfter(SLTNode* pos, SLTDataType x);
void SLTEraseAfter(SLTNode* pos);
```

### 2. 初版 `SList.c`

```c title="SList.c (初版)"
#include "SList.h"

void SLTPrint(SLTNode* cur) {
    SLTNode* pcur = cur;
    while (pcur) {
        printf("%d -> ", pcur->data);
        pcur = pcur->next;
    }
    printf("NULL\n");
}

SLTNode* SLTbuyNode(SLTDataType x) {
    SLTNode* newnode = malloc(sizeof(SLTNode));
    if (!newnode) {
        perror("malloc");
        exit(1);
    }
    newnode->data = x;
    newnode->next = NULL;

    return newnode;
}

void SLTPushBack(SLTNode** pphead, SLTDataType x) {
    assert(pphead);
    SLTNode* newnode = SLTbuyNode(x);
    if (*pphead == NULL) {
        *pphead = newnode;
    } else {
        SLTNode* ptail = *pphead;
        while (ptail->next) {
            ptail = ptail->next;
        }
        ptail->next = newnode;
    }
}

void SLTPushBack_Wrong(SLTNode* phead, SLTDataType x) {
    SLTNode* newnode = SLTbuyNode(x);

    if (phead == NULL) {
        phead = newnode; // ❌ 只改了局部变量 phead，外面 plist 根本没变
    } else {
        SLTNode* ptail = phead;
        while (ptail->next) {
            ptail = ptail->next;
        }
        ptail->next = newnode; // 这一句其实能生效，因为改的是堆上节点
    }
}

void SLTPushFront(SLTNode** pphead, SLTDataType x) {
    assert(pphead);
    SLTNode* newnode = SLTbuyNode(x);
    newnode->next = *pphead;
    *pphead = newnode;
}

void SLTPopBack(SLTNode** pphead) {
    assert(pphead && *pphead);
    if ((*pphead)->next == NULL) {
        free(*pphead);
        *pphead = NULL;
    } else {
        SLTNode* prev = NULL;
        SLTNode* ptail = *pphead;
        while (ptail->next) {
            prev = ptail;
            ptail = ptail->next;
        }
        free(ptail);
        prev->next = NULL;
    }
}

void SLTPopFront(SLTNode** pphead) {
    assert(pphead && *pphead);
    SLTNode* next = (*pphead)->next;
    free(*pphead);
    *pphead = next;
}

SLTNode* SLTFind(SLTNode* phead, SLTDataType x) {
    SLTNode* cur = phead;
    while (cur) {
        if (cur->data == x)
            return cur;
        cur = cur->next;
    }
    return NULL;
}

void SLTInsert(SLTNode** pphead, SLTNode* pos, SLTDataType x) {
    assert(pphead && pos);
    if (pos == *pphead) {
        SLTPushFront(pphead, x);
    } else {
        SLTNode* newnode = SLTbuyNode(x);
        SLTNode* prev = *pphead;
        while (prev->next != pos) {
            prev = prev->next;
        }
        newnode->next = prev->next;
        prev->next = newnode;
    }
}

void SLTErase(SLTNode** pphead, SLTNode* pos) {
    assert(pphead && pos);
    if (pos == *pphead) {
        SLTPopFront(pphead);
    } else {
        SLTNode* prev = *pphead;
        while (prev->next != pos) {
            prev = prev->next;
        }
        prev->next = pos->next;
        free(pos);
        pos = NULL;
    }
}

void SLTInsertAfter(SLTNode* pos, SLTDataType x) {
    assert(pos);
    SLTNode* newnode = SLTbuyNode(x);
    newnode->next = pos->next;
    pos->next = newnode;
}

void SLTEraseAfter(SLTNode* pos) {
    assert(pos && pos->next);
    SLTNode* del = pos->next;
    pos->next = del->next;
    free(del);
}

void SLTDestroy(SLTNode** pphead) {
    assert(pphead);
    SLTNode* cur = *pphead;
    while (cur) {
        SLTNode* next = cur->next;
        free(cur);
        cur = next;
    }
    *pphead = NULL;
}
```

> [!TIP]
> **先点赞初版里已经非常扎实的 5 个高光细节：**
>
> 1. **头插与头删极简无冗余分支**：`SLTPushFront` 与 `SLTPopFront` 都天然统一了空表 / 单节点表与多节点表，没有任何多余的 `if/else`；
> 2. **零 Use-After-Free 意识**：`SLTPopFront`、`SLTEraseAfter` 与 `SLTDestroy` 全部严格遵守 **「先保存 `next` / `del`，再 `free`」**，彻底避免释放后继续读取 `cur->next` 的未定义行为；
> 3. **尾删精准区分单节点边界**：`SLTPopBack` 单独判断 `(*pphead)->next == NULL`，避免链表仅剩 1 个节点时 `prev` 依然为 `NULL` 导致 `prev->next = NULL` 崩溃；
> 4. **头节点特例主动复用**：`SLTInsert` 与 `SLTErase` 遇到 `pos == *pphead` 直接委托 `SLTPushFront` / `SLTPopFront`，逻辑清晰不重复；
> 5. **销毁彻底且幂等**：`SLTDestroy` 逐个释放节点后将 `*pphead = NULL`，从源头消灭外部野指针，重复调用同样安全。

---

## 三、指针重连核心铁律与工程级重构：8 项关键改进

在动手写规范版之前，先把单链表操作里 **最容易写反或混淆的两件事** 用一张图钉死在脑子里：

1. **指针重连顺序铁律（「先连后，再断前」）**：`SLTInsertAfter` 中必须先执行 `newnode->next = pos->next;` 拉住后半条链，再改 `pos->next = newnode;`——顺序写反立刻酿成 **自环死循环 + 后半链全部内存泄漏**；
2. **`pos` 前插/删 vs `pos` 后插/删的复杂度分野**：因为单链表没有前驱指针 `prev`，在 `pos` 前插入或删除 `pos` 本身不得不从 `*pphead` 线性遍历（$O(n)$ 且需二级指针）；而在 `pos` 后插入或删除 `pos->next` 只需改 `pos->next`（$O(1)$ 且连头指针都不用传！）。

![单链表指针重连顺序铁律与前后插删复杂度对比](../../assets/images/slist-implementation/slist-insert-erase-rewiring.svg)

对照初版 `SList.h` 与 `SList.c`，从「能跑通」跃升到「工程级 C 代码」，下面这 **8 项重构** 极具含金量：

1. **修复 `SLTInsert` / `SLTErase` 在空表或非法 `pos` 下的空指针崩溃隐患**：
   初版的查找循环写成 `while (prev->next != pos)`，没有校验 `prev != NULL`！如果链表本身为空（`*pphead == NULL`），或者调用方错传了一个不属于当前链表的 `pos`，`prev` 走到链表尾部变成 `NULL` 后继续解引用 `prev->next` 会 **直接段错误崩溃**。
   规范版改为 `while (prev != NULL && prev->next != pos)`，并在循环结束后严格检查 `prev != NULL`！
2. **修复 `SLTInsert` 先 `malloc` 后查 `prev` 的潜在内存泄漏**：
   初版在 `else` 分支里先调用 `SLTbuyNode(x)` 申请堆节点，再去找 `prev`。一旦 `pos` 不在链表中触发失败返回，刚刚 `malloc` 出来的 `newnode` 就白白泄漏了。规范版调整为 **先找到合法的 `prev`，确认无误后再申请新节点**。
3. **拆穿 `SLTErase` 末尾 `pos = NULL;` 的「局部复印件假象」**：
   回看初版 `SLTErase` 最后两行：
   ```c
   free(pos);
   pos = NULL; // ⚠️ 这行对外面的实参毫无作用！
   ```
   套用上一篇 [盒子 vs 房子内存模型](/blog/posts/c-linked-list-single-vs-double-pointer/) 一眼看穿：`pos` 是值传递进来的 **局部指针变量复印件**，`pos = NULL;` 只把函数内部即将销毁的局部盒子清空了，调用方代码里那个 `SLTNode* target = SLTFind(plist, 20); SLTErase(&plist, target);` 中的 `target` 依然存着被释放的地址（野指针）！规范版移除这句容易让人产生虚假安全感的无效赋值，改为在接口注释中明确约定：**调用方在 `SLTErase` 后应主动将外部持有的 `pos` 置空**。
4. **用 `static` 封装内部函数、清理演示接口并统一命名风格**：
   - 节点申请函数 `SLTbuyNode` 属于内部实现细节，调用方不需要直接接触——将其从 `SList.h` 移除，在 `SList.c` 中改为 `static SLTNode* SLTBuyNode(SLTDataType x)`（同时把小写 `b` 统一为大驼峰 `Buy`）；
   - 把教学反例 `SLTPushBack_Wrong` 从正式库接口中移除；
   - 统一 `.h` 与 `.c` 中 `SLTPrint` 的形参名为 `phead`。
5. **库函数返回 `bool` 替代粗暴 `exit(1)` + `sizeof(*newnode)` 防御写法**：
   延续 `#01` 动态顺序表的库设计规范：基础容器库不应在内存分配失败时擅自 `exit(1)` 强杀宿主进程。`SLTBuyNode` 在 `malloc` 失败时直接返回 `NULL`，所有会申请节点的插入接口（`SLTPushBack` / `SLTPushFront` / `SLTInsert` / `SLTInsertAfter`）返回 `bool`，把错误处理权交还调用方；同时使用 `(SLTNode*)malloc(sizeof(*newnode))` 兼顾 C/C++ 双模式编译且不怕后续改类型名。
6. **精准分层 `const` 语义（为什么 `SLTPrint`/`SLTSize` 加 `const`，而 `SLTFind` 不加？）**：
   - `SLTPrint`、`SLTSize`、`SLTEmpty` 均为纯只读接口，形参一律改为 `const SLTNode* phead`；
   - 而 `SLTFind` 返回的节点指针通常要立刻交给 `SLTInsert` / `SLTErase` / `SLTInsertAfter` 做修改。C 语言没有函数重载，如果把 `SLTFind` 形参写成 `const SLTNode*` 却返回非 `const` 的 `SLTNode*`，就不得不强转剥离 `const`（触发 `-Wcast-qual` 告警）。因此保持 `SLTNode* SLTFind(SLTNode* phead, SLTDataType x)` 反而是严谨的 C 接口风格。
7. **头文件最小化包含 + 补齐只读接口 + 格式宏解耦**：
   - `SList.h` 仅保留声明必需的 `<stdbool.h>` 与 `<stddef.h>`，把 `<stdio.h>`、`<stdlib.h>`、`<assert.h>` 全部收回 `SList.c`，避免污染引入方命名空间；
   - 补齐 `SLTSize` 与 `SLTEmpty` 两个高频只读辅助接口，并引入 `#define SLT_DATA_FMT "%d"` 解耦 `SLTPrint` 与具体元素类型。
8. **思维拓展：`SLTInsert` 在 `pos` 之前插入，有没有 $O(1)$ 的「偷天换日法」？**
   如果已知节点 `pos` 且不想花 $O(n)$ 从头找 `prev`，其实存在一个非常巧妙的算法技巧：**先在 `pos` 后面 $O(1)$ 插入新节点，再交换 `pos->data` 与 `newnode->data`！** 从逻辑序列看，新值确实跑到了原值的前面。
   > [!WARNING]
   > **工程警示**：偷天换日法会改变 `pos` 节点自身承载的数据，如果业务代码外部还保存着指向原 `pos` 节点的指针（把它当作稳定句柄），该句柄指向的数据会被悄悄换掉！因此在通用 C 容器库中，`SLTInsert` 仍应老老实实寻找前驱，高频插入场景则直接优先使用 `SLTInsertAfter`。

---

## 四、工程规范版完整实现（零告警编译 + 完整自测）

### 1. 规范版 `SList.h`

```c title="SList.h (工程规范版)"
#pragma once

#include <stdbool.h>
#include <stddef.h>

typedef int SLTDataType;
#define SLT_DATA_FMT "%d"

typedef struct SListNode {
    SLTDataType data;
    struct SListNode* next;
} SLTNode;

// 只读状态与遍历查询
void   SLTPrint(const SLTNode* phead);
size_t SLTSize(const SLTNode* phead);
bool   SLTEmpty(const SLTNode* phead);
SLTNode* SLTFind(SLTNode* phead, SLTDataType x);

// 头尾增删（插入返回 bool，malloc 失败返回 false，不强杀进程）
bool SLTPushBack(SLTNode** pphead, SLTDataType x);
bool SLTPushFront(SLTNode** pphead, SLTDataType x);
void SLTPopBack(SLTNode** pphead);
void SLTPopFront(SLTNode** pphead);

// 指定位置增删：前插/删自身 O(n)，后插/删后继 O(1)
// 注意：SLTErase 释放 pos 后无法修改调用方外部指针，调用方应主动将外部 pos 置空
bool SLTInsert(SLTNode** pphead, SLTNode* pos, SLTDataType x);
void SLTErase(SLTNode** pphead, SLTNode* pos);
bool SLTInsertAfter(SLTNode* pos, SLTDataType x);
void SLTEraseAfter(SLTNode* pos);

// 销毁整条链表并将外部头指针置为 NULL
void SLTDestroy(SLTNode** pphead);
```

### 2. 规范版 `SList.c`

```c title="SList.c (工程规范版)"
#include "SList.h"

#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

// 内部辅助函数：static 隐藏实现，分配失败返回 NULL 交由上层处理
static SLTNode* SLTBuyNode(SLTDataType x) {
    SLTNode* newnode = (SLTNode*)malloc(sizeof(*newnode));
    if (newnode == NULL) {
        return NULL;
    }
    newnode->data = x;
    newnode->next = NULL;
    return newnode;
}

void SLTPrint(const SLTNode* phead) {
    const SLTNode* cur = phead;
    while (cur != NULL) {
        printf(SLT_DATA_FMT " -> ", cur->data);
        cur = cur->next;
    }
    printf("NULL\n");
}

size_t SLTSize(const SLTNode* phead) {
    size_t count = 0;
    const SLTNode* cur = phead;
    while (cur != NULL) {
        ++count;
        cur = cur->next;
    }
    return count;
}

bool SLTEmpty(const SLTNode* phead) {
    return phead == NULL;
}

SLTNode* SLTFind(SLTNode* phead, SLTDataType x) {
    SLTNode* cur = phead;
    while (cur != NULL) {
        if (cur->data == x) {
            return cur;
        }
        cur = cur->next;
    }
    return NULL;
}

bool SLTPushBack(SLTNode** pphead, SLTDataType x) {
    assert(pphead != NULL);
    SLTNode* newnode = SLTBuyNode(x);
    if (newnode == NULL) {
        return false;
    }

    if (*pphead == NULL) {
        *pphead = newnode;
    } else {
        SLTNode* ptail = *pphead;
        while (ptail->next != NULL) {
            ptail = ptail->next;
        }
        ptail->next = newnode;
    }
    return true;
}

bool SLTPushFront(SLTNode** pphead, SLTDataType x) {
    assert(pphead != NULL);
    SLTNode* newnode = SLTBuyNode(x);
    if (newnode == NULL) {
        return false;
    }
    newnode->next = *pphead;
    *pphead = newnode;
    return true;
}

void SLTPopBack(SLTNode** pphead) {
    assert(pphead != NULL && *pphead != NULL);

    if ((*pphead)->next == NULL) {
        free(*pphead);
        *pphead = NULL;
    } else {
        SLTNode* prev = NULL;
        SLTNode* ptail = *pphead;
        while (ptail->next != NULL) {
            prev = ptail;
            ptail = ptail->next;
        }
        free(ptail);
        prev->next = NULL;
    }
}

void SLTPopFront(SLTNode** pphead) {
    assert(pphead != NULL && *pphead != NULL);
    SLTNode* next = (*pphead)->next;
    free(*pphead);
    *pphead = next;
}

// 在 pos 之前插入：先确认 pos 在当前链表中，再申请节点，防泄漏与空指针崩溃
bool SLTInsert(SLTNode** pphead, SLTNode* pos, SLTDataType x) {
    assert(pphead != NULL && *pphead != NULL && pos != NULL);

    if (pos == *pphead) {
        return SLTPushFront(pphead, x);
    }

    SLTNode* prev = *pphead;
    while (prev != NULL && prev->next != pos) {
        prev = prev->next;
    }
    if (prev == NULL) {
        // pos 不在当前链表中，安全失败而非解引用 NULL 崩溃
        return false;
    }

    SLTNode* newnode = SLTBuyNode(x);
    if (newnode == NULL) {
        return false;
    }
    newnode->next = pos;
    prev->next = newnode;
    return true;
}

// 删除 pos 节点本身：调用方在返回后应主动将自己持有的 pos 变量置为 NULL
void SLTErase(SLTNode** pphead, SLTNode* pos) {
    assert(pphead != NULL && *pphead != NULL && pos != NULL);

    if (pos == *pphead) {
        SLTPopFront(pphead);
        return;
    }

    SLTNode* prev = *pphead;
    while (prev != NULL && prev->next != pos) {
        prev = prev->next;
    }
    assert(prev != NULL); // 严格断言：pos 必须属于当前链表

    prev->next = pos->next;
    free(pos);
}

// 在 pos 之后插入：O(1)，严守「先连后，再断前」
bool SLTInsertAfter(SLTNode* pos, SLTDataType x) {
    assert(pos != NULL);
    SLTNode* newnode = SLTBuyNode(x);
    if (newnode == NULL) {
        return false;
    }
    newnode->next = pos->next;
    pos->next = newnode;
    return true;
}

// 删除 pos 之后的节点：O(1)
void SLTEraseAfter(SLTNode* pos) {
    assert(pos != NULL && pos->next != NULL);
    SLTNode* del = pos->next;
    pos->next = del->next;
    free(del);
}

void SLTDestroy(SLTNode** pphead) {
    assert(pphead != NULL);
    SLTNode* cur = *pphead;
    while (cur != NULL) {
        SLTNode* next = cur->next;
        free(cur);
        cur = next;
    }
    *pphead = NULL;
}
```

### 3. 配套边界自测 `test.c`

覆盖空表尾插/头插、单节点尾删、中间前插/后插、节点查找、删除头节点/中间节点/后继节点、非法 `pos` 防护以及重复销毁复用：

```c title="test.c"
#include "SList.h"

#include <assert.h>
#include <stdio.h>

int main(void) {
    SLTNode* plist = NULL;
    assert(SLTEmpty(plist) && SLTSize(plist) == 0);

    // 1. 尾插与头插（覆盖空表与非空表）
    assert(SLTPushBack(&plist, 10));
    assert(SLTPushBack(&plist, 20));
    assert(SLTPushBack(&plist, 30));
    assert(SLTPushFront(&plist, 5));
    assert(SLTSize(plist) == 4);
    SLTPrint(plist); // 5 -> 10 -> 20 -> 30 -> NULL

    // 2. 查找 + pos 前插与 pos 后插
    SLTNode* pos20 = SLTFind(plist, 20);
    assert(pos20 != NULL);
    assert(SLTInsert(&plist, pos20, 15));      // 在 20 前插 15
    assert(SLTInsertAfter(pos20, 25));         // 在 20 后插 25
    assert(SLTInsert(&plist, plist, 1));       // 在头节点前插 1（等价头插）
    SLTPrint(plist); // 1 -> 5 -> 10 -> 15 -> 20 -> 25 -> 30 -> NULL

    // 3. 验证不属于当前链表的非法 pos 不会崩溃
    SLTNode alien = {999, NULL};
    assert(!SLTInsert(&plist, &alien, 888));

    // 4. 删除 pos 后继、删除 pos 本身、头删与尾删
    SLTEraseAfter(pos20); // 删掉 25
    SLTErase(&plist, pos20);
    pos20 = NULL;         // 调用方主动置空，彻底防野指针
    SLTPopFront(&plist);  // 删掉 1
    SLTPopBack(&plist);   // 删掉 30
    SLTPrint(plist);      // 5 -> 10 -> 15 -> NULL
    assert(SLTSize(plist) == 3);

    // 5. 连续尾删直至单节点清空
    SLTPopBack(&plist);
    SLTPopBack(&plist);
    SLTPopBack(&plist);
    assert(SLTEmpty(plist));

    // 6. 重新插入后测试销毁与幂等重复销毁
    assert(SLTPushFront(&plist, 42));
    SLTDestroy(&plist);
    SLTDestroy(&plist);
    assert(plist == NULL && SLTSize(plist) == 0);

    printf("All SList tests passed!\n");
    return 0;
}
```

---

## 五、复杂度全景、天然短板与下一站预告

### 1. 无头单链表全接口复杂度与形参速查

| 操作                      | 形参类型           | 时间复杂度 | 空间复杂度 | 底层说明                               |
| :------------------------ | :----------------- | :--------- | :--------- | :------------------------------------- |
| **头插 `SLTPushFront`**   | `SLTNode** pphead` | **$O(1)$** | $O(1)$     | 直接修改新节点 `next` 与 `*pphead`     |
| **头删 `SLTPopFront`**    | `SLTNode** pphead` | **$O(1)$** | $O(1)$     | 暂存下一节点并释放旧头                 |
| **后插 `SLTInsertAfter`** | `SLTNode* pos`     | **$O(1)$** | $O(1)$     | 无需头指针，直接改 `pos->next`         |
| **后删 `SLTEraseAfter`**  | `SLTNode* pos`     | **$O(1)$** | $O(1)$     | 无需头指针，跨过并释放 `pos->next`     |
| **尾插 `SLTPushBack`**    | `SLTNode** pphead` | **$O(n)$** | $O(1)$     | 需遍历寻找尾节点（空表需改 `*pphead`） |
| **尾删 `SLTPopBack`**     | `SLTNode** pphead` | **$O(n)$** | $O(1)$     | 需遍历寻找倒数第二个节点 `prev`        |
| **前插 `SLTInsert`**      | `SLTNode** pphead` | **$O(n)$** | $O(1)$     | 单链表无 `prev`，须从头找前驱          |
| **删除 `SLTErase`**       | `SLTNode** pphead` | **$O(n)$** | $O(1)$     | 须从头找前驱（删头则退化为头删）       |
| **查找 / 求长 / 销毁**    | `SLTNode*` / `**`  | **$O(n)$** | $O(1)$     | 物理分散不支持随机访问，只能顺序扫描   |

### 2. 无头单链表留下的两大遗憾（引出下一篇！）

手写完无头单链表后，你会明显感受到它虽治好了顺序表的「搬移与扩容痛点」，却也暴露出两个相当别扭的地方：

1. **找前驱太费劲**：尾插、尾删、指定前插、删除自身明明只想改一个指针，却因为无法往回走，被迫从头遍历 $O(n)$；
2. **无哨兵头节点导致边界繁琐**：几乎每个修改接口都得传二级指针 `SLTNode**`，还要反复特判空表、单节点表、头节点命中等边界（连刚刷过的 [LeetCode 203](/blog/posts/leetcode-203-remove-linked-list-elements/) 都要靠临时 `dummy` 哨兵来化繁为简）。

如果给链表同时加上 **「哨兵位头节点 + `prev` 前驱指针 + 首尾成环」** 三件套呢？——那就是链表家族的终极完全体：**带头双向循环链表（Doubly Circular Linked List）**！所有头尾插删、任意位置插删瞬间全部进化为 **$O(1)$**，而且彻底告别二级指针与空表特判。

下一篇 **手写数据结构 #03**，我们就来亲手实现它！
