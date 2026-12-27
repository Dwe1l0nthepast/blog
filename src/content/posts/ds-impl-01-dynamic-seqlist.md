---
author: Dwe1l0nthepast
pubDatetime: 2026-12-27T04:15:00Z
title: "手写数据结构 #01：动态顺序表（SeqList）的完整 C 实现与工程级重构"
featured: false
draft: false
tags:
  - 数据结构
  - C语言
  - 顺序表
  - 内存管理
  - 系统级编程
series:
  name: 数据结构手写实现
  order: 1
description: 《数据结构手写实现》专栏开篇第 1 篇！从零手写 C 语言动态顺序表（SeqList），完整保留初版头文件与源文件实现，深入图解栈堆内存布局、realloc 原地/异地扩容双路径与插入删除搬移方向，并逐条拆解向工程规范版重构的 8 项核心改进（static 封装、反转委托复用、memmove、size_t 防溢出、bool 错误返回与头文件解耦）。
---

这是新开 **《数据结构手写实现》** 专栏的第 1 篇文章。至此，博客里的算法与数据结构内容正式形成三条清晰主线：

- **《数据结构手写实现》**（本专栏）：从零手写每一种经典数据结构的底层代码，吃透内存布局、指针操作与工程封装；
- **《数据结构与算法刷题》**：单题深度精讲（多解法演进与直觉图解，如 [LeetCode 189. 轮转数组](/blog/posts/leetcode-189-rotate-array/)）；
- **《数据结构与算法日常练习》**：每日基础题与模板题打卡复盘（如 [日常练习 #01](/blog/posts/daily-practice-2026-12-26/)）。

专栏开篇第一站，是所有容器的共同地基——**动态顺序表（Dynamic Sequential List，`SeqList`）**。无论是 C++ 的 `std::vector`、Java 的 `ArrayList` 还是 Python 的 `list`，底层骨架都是它。

---

## 一、核心设计：内存布局与 `realloc` 扩容机制

顺序表在逻辑上线性相邻，在物理内存中也 **必须连续存放**。如果用固定长度的静态数组（`SLDataType arr[N]`），开小了不够用、开大了白浪费；因此动态顺序表采用 **「栈上小结构体 + 堆上连续动态数组」** 的经典架构：

- `arr`：指向堆区连续内存首地址的指针；
- `size`：当前有效元素个数（逻辑长度）；
- `capacity`：当前已申请的堆空间总容量（物理容量），始终保持 `0 <= size <= capacity`。

当 `size == capacity` 时触发扩容，核心依托 C 标准库的 `realloc` 完成：

1. **为什么初次分配也可以直接调用 `realloc`？**
   C 标准明确规定：`realloc(NULL, bytes)` 的行为完全等价于 `malloc(bytes)`。因此 `SLInit` 把 `arr` 置为 `NULL` 后，第一次插入时就能用同一套扩容逻辑自然申请初始空间（如 4 格）。
2. **为什么按 2 倍几何扩容，而不是每次只加 1 格或加 10 格？**
   如果每次定长 `+k` 扩容，连续尾插 $n$ 次会触发 $\Theta(n)$ 次搬家，总拷贝代价高达 $O(n^2)$；而按 **2 倍（或 1.5 倍）几何倍增**，虽然单次满容扩容需要 $O(n)$ 拷贝，但把拷贝成本均摊到前面每一次普通尾插上，单次尾插的 **摊还时间复杂度严格为 $O(1)$**（具体势能法与记账法证明可回看 [《时间复杂度完全指南》](/blog/posts/time-complexity-complete-guide/)）。
3. **`realloc` 底层到底发生了什么？**
   取决于堆区尾部紧邻空间是否空闲，存在 **原地扩容** 与 **异地扩容** 两条路径——下面这张图把内存映射与扩容双路径画得一清二楚：

![动态顺序表内存布局与 realloc 扩容双路径图解](../../assets/images/seqlist-implementation/seqlist-memory-and-realloc.svg)

---

## 二、我的初版完整实现（原样保留 + 亮点点评）

先完整保留自己亲手写出的初版 `SeqList.h` 和 `SeqList.c`：

### 1. 初版 `SeqList.h`

```c title="SeqList.h (初版)"
#pragma once
#include <stdio.h>
#include <stdlib.h>
#include <assert.h>

typedef int SLDataType;
typedef struct SeqList {
    SLDataType* arr;
    int size;
    int capacity;
} SL;

void SLInit(SL* ps);
void SLDestroy(SL* ps);
void SLPrint(const SL* ps);
void SLCheckCapacity(SL* ps);
void SLPushBack(SL* ps, SLDataType x);
void SLPopBack(SL* ps);
void SLPushFront(SL* ps, SLDataType x);
void SLPopFront(SL* ps);
void SLInsert(SL* ps, int pos, SLDataType x);
void SLErase(SL* ps, int pos);
int  SLFind(SL* ps, SLDataType x);
```

### 2. 初版 `SeqList.c`

```c title="SeqList.c (初版)"
#include "SeqList.h"

void SLInit(SL* ps) {
    ps->arr = NULL;
    ps->size = 0;
    ps->capacity = 0;
}

void SLCheckCapacity(SL* ps) {
    if (ps->size == ps->capacity) {
        int newcapacity = ps->capacity == 0 ? 4 : ps->capacity * 2;
        void* newaddr = realloc(ps->arr, sizeof(SLDataType) * newcapacity);
        if (!newaddr) {
            perror("realloc");
            exit(1);
        }
        ps->arr = newaddr;
        ps->capacity = newcapacity;
    }
}

void SLPushBack(SL* ps, SLDataType x) {
    assert(ps);
    SLCheckCapacity(ps);
    ps->arr[ps->size] = x;
    ps->size++;
}

void SLPushFront(SL* ps, SLDataType x) {
    assert(ps);
    SLCheckCapacity(ps);
    for (int i = ps->size; i > 0; --i) {
        ps->arr[i] = ps->arr[i - 1];
    }
    ps->arr[0] = x;
    ps->size++;
}

void SLPopBack(SL* ps) {
    assert(ps && ps->size > 0);
    ps->size--;
}

void SLPopFront(SL* ps) {
    assert(ps && ps->size > 0);
    for (int i = 1; i < ps->size; ++i) {
        ps->arr[i - 1] = ps->arr[i];
    }
    ps->size--;
}

void SLPrint(const SL* ps) {
    assert(ps);
    for (int i = 0; i < ps->size; ++i) {
        printf("%d", ps->arr[i]);
        if (i < ps->size - 1) {
            printf("->");
        }
    }
}

void SLInsert(SL* ps, int pos, SLDataType x) {
    assert(ps);
    assert(pos >= 0 && pos <= ps->size);
    if (pos == 0) {
        SLPushFront(ps, x);
        return;
    }
    if (pos == ps->size) {
        SLPushBack(ps, x);
        return;
    }

    SLCheckCapacity(ps);
    for (int i = ps->size; i > pos; --i) {
        ps->arr[i] = ps->arr[i - 1];
    }
    ps->arr[pos] = x;
    ps->size++;
}

void SLErase(SL* ps, int pos) {
    assert(ps);
    assert(pos >= 0 && pos < ps->size);
    if (pos == 0) {
        SLPopFront(ps);
        return;
    }
    if (pos == ps->size - 1) {
        SLPopBack(ps);
        return;
    }
    for (int i = pos + 1; i < ps->size; ++i) {
        ps->arr[i - 1] = ps->arr[i];
    }
    ps->size--;
}

void SLDestroy(SL* ps) {
    assert(ps);
    free(ps->arr);
    ps->arr = NULL;
    ps->size = ps->capacity = 0;
}

int SLFind(SL* ps, SLDataType x) {
    assert(ps);
    for (int i = 0; i < ps->size; ++i) {
        if (ps->arr[i] == x)
            return i;
    }
    return -1;
}
```

> [!TIP]
> **先肯定初版里已经非常扎实的 5 个好习惯：**
>
> 1. **`realloc` 先用临时变量接住再判空**：避开了新手最容易犯的 `ps->arr = realloc(ps->arr, ...)` 内存泄漏坑；
> 2. **搬移方向完全正确**：插入（头插/中插）严格 **从后往前** 右移防覆盖，删除（头删/中删）严格 **从前往后** 左移补位；
> 3. **区间断言精准区分**：插入允许 `pos <= ps->size`（末尾追加合法），删除严格要求 `pos < ps->size`（空表或越界立即拦截）；
> 4. **销毁彻底清零**：`SLDestroy` 释放后同时置 `arr = NULL` 并清零 `size`/`capacity`，杜绝野指针且天然支持重复销毁（`free(NULL)` 安全无副作用）；
> 5. **善用 `const` 意识**：已经给 `SLPrint` 加上了 `const SL* ps`。

---

## 三、从「能跑通」到「工程规范」：8 项进阶重构拆解

初版逻辑完全正确，但如果放到真实 C 工程或面试代码评审里，下面这 **8 个维度** 可以让代码质感再上一个大台阶：

1. **补齐漏掉的 `assert(ps)`**：初版中 `SLInit` 与 `SLCheckCapacity` 漏了空指针断言，其余函数都写了；保持全接口防御一致。
2. **给只读查询 `SLFind` 补上 `const`**：`SLFind` 不会修改顺序表，签名改为 `SLFind(const SL* ps, SLDataType x)`，这样调用方持有 `const SL*` 时也能正常查找。
3. **反转接口委托方向，干掉重复搬移代码（DRY 原则）**：
   初版让 `SLInsert` 去调 `SLPushFront`/`SLPushBack`，结果「右移循环」在 `SLPushFront` 和 `SLInsert` 里各写了一遍，「左移循环」在 `SLPopFront` 和 `SLErase` 里又各写了一遍。
   **反过来想**：头插就是 `SLInsert(ps, 0, x)`，尾插就是 `SLInsert(ps, ps->size, x)`；头删就是 `SLErase(ps, 0)`，尾删就是 `SLErase(ps, ps->size - 1)`！把搬移逻辑唯一收敛到 `SLInsert` 和 `SLErase`，四个头尾接口瞬间各只需一行代码！
4. **用 `static` 隐藏内部扩容细节**：
   扩容是顺序表内部维护的不变量，调用方根本不需要手动调 `SLCheckCapacity`。把它从 `SeqList.h` 移除，在 `SeqList.c` 中写成 `static bool SLReserve(SL* ps, size_t minCapacity)`，做好信息隐藏（Encapsulation）。
5. **用 `memmove` 替代手写搬移循环**：
   `memmove` 专为 **源区间与目标区间内存重叠** 而设计，标准库底层会自动按方向选择拷法并走 SIMD / 硬件块指令加速，一行代码同时解决插入右移和删除左移。
6. **统一 `size_t` + 乘法溢出防线 + 显式指针类型**：
   - 数组长度与下标在 C 工程中天然非负，使用 `size_t` 契合 `sizeof`/`malloc`/`memmove` 接口；
   - 扩容前检查 `newCapacity > SIZE_MAX / sizeof(SLDataType)`，防止极大容量时 `newCapacity * 2` 或乘 `sizeof` 发生整型回绕（Wrap-around）申请到极小内存引发堆越界；
   - `SLDataType* tmp = (SLDataType*)realloc(...)` 兼容 C 与 C++ 两种编译模式，避免 `void*` 隐式转换报错。
7. **库函数返回 `bool`，不要粗暴 `exit(1)`**：
   在库代码里一旦扩容失败就直接 `exit(1)` 会强杀整个宿主进程，让上层来不及落盘或优雅降级。把可能分配内存的接口改为返回 `bool`（`true` 成功 / `false` 失败），把错误处理权交还给调用方。
8. **头文件最小化包含 + 打印格式解耦**：
   - `SeqList.h` 只包含声明本身必需的 `<stddef.h>` 和 `<stdbool.h>`，把 `<stdio.h>`、`<stdlib.h>`、`<string.h>`、`<assert.h>` 统统放回 `SeqList.c`，避免污染所有引入头文件的业务代码；
   - 配套定义 `#define SL_DATA_FMT "%d"`，未来把 `SLDataType` 改成 `double` 或 `long long` 时只需同步修改这两行，并在 `SLPrint` 末尾补齐换行与空表提示。

下面这张图直观展示了搬移方向的防覆盖铁律，以及重构前后接口依赖关系的蜕变：

![顺序表搬移方向铁律与接口复用架构重构对比](../../assets/images/seqlist-implementation/seqlist-shift-and-reuse.svg)

---

## 四、工程规范版完整实现（可直接编译零告警）

### 1. 规范版 `SeqList.h`

```c title="SeqList.h (工程规范版)"
#pragma once

#include <stdbool.h>
#include <stddef.h>

typedef int SLDataType;
#define SL_DATA_FMT "%d"

// 找不到目标元素时的哨兵返回值（等价于 C++ std::string::npos）
#define SL_NPOS ((size_t)-1)

typedef struct SeqList {
    SLDataType* arr;
    size_t size;
    size_t capacity;
} SL;

// 生命周期管理
void SLInit(SL* ps);
void SLDestroy(SL* ps);

// 只读状态与遍历查询
size_t SLSize(const SL* ps);
size_t SLCapacity(const SL* ps);
bool   SLEmpty(const SL* ps);
size_t SLFind(const SL* ps, SLDataType x);
void   SLPrint(const SL* ps);

// 核心修改接口（需要扩容的接口返回 bool，由调用方决定错误处理策略）
bool SLInsert(SL* ps, size_t pos, SLDataType x);
bool SLPushBack(SL* ps, SLDataType x);
bool SLPushFront(SL* ps, SLDataType x);

void SLErase(SL* ps, size_t pos);
void SLPopBack(SL* ps);
void SLPopFront(SL* ps);
```

### 2. 规范版 `SeqList.c`

```c title="SeqList.c (工程规范版)"
#include "SeqList.h"

#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define SL_INIT_CAPACITY 4

// 内部辅助函数：static 隐藏实现细节，确保容量至少达到 minCapacity
static bool SLReserve(SL* ps, size_t minCapacity) {
    assert(ps != NULL);
    if (ps->capacity >= minCapacity) {
        return true;
    }

    size_t newCapacity = (ps->capacity == 0) ? SL_INIT_CAPACITY : ps->capacity;
    while (newCapacity < minCapacity) {
        // 防止容量翻倍发生无符号整型回绕
        if (newCapacity > SIZE_MAX / 2) {
            newCapacity = minCapacity;
            break;
        }
        newCapacity *= 2;
    }

    // 防止字节数乘法溢出
    if (newCapacity > SIZE_MAX / sizeof(SLDataType)) {
        return false;
    }

    SLDataType* tmp =
        (SLDataType*)realloc(ps->arr, newCapacity * sizeof(SLDataType));
    if (tmp == NULL) {
        return false; // 扩容失败时原 ps->arr 依然完好无损，不强杀进程
    }

    ps->arr = tmp;
    ps->capacity = newCapacity;
    return true;
}

void SLInit(SL* ps) {
    assert(ps != NULL);
    ps->arr = NULL;
    ps->size = 0;
    ps->capacity = 0;
}

void SLDestroy(SL* ps) {
    assert(ps != NULL);
    free(ps->arr);
    ps->arr = NULL;
    ps->size = 0;
    ps->capacity = 0;
}

size_t SLSize(const SL* ps) {
    assert(ps != NULL);
    return ps->size;
}

size_t SLCapacity(const SL* ps) {
    assert(ps != NULL);
    return ps->capacity;
}

bool SLEmpty(const SL* ps) {
    assert(ps != NULL);
    return ps->size == 0;
}

// 统一插入引擎：允许 pos == ps->size（尾插）
bool SLInsert(SL* ps, size_t pos, SLDataType x) {
    assert(ps != NULL);
    assert(pos <= ps->size);

    if (!SLReserve(ps, ps->size + 1)) {
        return false;
    }

    // 若不是尾插，用 memmove 将 [pos, size) 整体右移 1 格（天然处理内存重叠）
    if (pos < ps->size) {
        memmove(ps->arr + pos + 1,
                ps->arr + pos,
                (ps->size - pos) * sizeof(SLDataType));
    }

    ps->arr[pos] = x;
    ps->size++;
    return true;
}

bool SLPushBack(SL* ps, SLDataType x) {
    assert(ps != NULL);
    return SLInsert(ps, ps->size, x);
}

bool SLPushFront(SL* ps, SLDataType x) {
    assert(ps != NULL);
    return SLInsert(ps, 0, x);
}

// 统一删除引擎：严格要求 pos < ps->size
void SLErase(SL* ps, size_t pos) {
    assert(ps != NULL);
    assert(pos < ps->size);

    // 若不是尾删，用 memmove 将 [pos + 1, size) 整体左移 1 格覆盖目标
    if (pos + 1 < ps->size) {
        memmove(ps->arr + pos,
                ps->arr + pos + 1,
                (ps->size - pos - 1) * sizeof(SLDataType));
    }
    ps->size--;
}

void SLPopBack(SL* ps) {
    assert(ps != NULL && ps->size > 0);
    SLErase(ps, ps->size - 1);
}

void SLPopFront(SL* ps) {
    assert(ps != NULL && ps->size > 0);
    SLErase(ps, 0);
}

size_t SLFind(const SL* ps, SLDataType x) {
    assert(ps != NULL);
    for (size_t i = 0; i < ps->size; ++i) {
        if (ps->arr[i] == x) {
            return i;
        }
    }
    return SL_NPOS;
}

void SLPrint(const SL* ps) {
    assert(ps != NULL);
    if (ps->size == 0) {
        printf("[] (size=0, cap=%zu)\n", ps->capacity);
        return;
    }
    for (size_t i = 0; i < ps->size; ++i) {
        printf(SL_DATA_FMT, ps->arr[i]);
        if (i + 1 < ps->size) {
            printf(" -> ");
        }
    }
    printf(" (size=%zu, cap=%zu)\n", ps->size, ps->capacity);
}
```

### 3. 配套边界自测 `test.c`

写完数据结构一定要用覆盖边界的最小自测跑一遍（空表 → 首次扩容 `0→4→8` → 头/中/尾插删 → 查找 → 销毁与复用）：

```c title="test.c"
#include "SeqList.h"

#include <assert.h>
#include <stdio.h>

int main(void) {
    SL sl;
    SLInit(&sl);
    assert(SLEmpty(&sl));

    // 1. 尾插触发 0 -> 4 -> 8 两次几何扩容
    for (int i = 1; i <= 5; ++i) {
        assert(SLPushBack(&sl, i * 10));
    }
    assert(SLSize(&sl) == 5 && SLCapacity(&sl) == 8);
    SLPrint(&sl); // 10 -> 20 -> 30 -> 40 -> 50 (size=5, cap=8)

    // 2. 头插与中间插入
    assert(SLPushFront(&sl, 5));
    assert(SLInsert(&sl, 3, 25));
    SLPrint(&sl); // 5 -> 10 -> 20 -> 25 -> 30 -> 40 -> 50 (size=7, cap=8)

    // 3. 查找验证
    assert(SLFind(&sl, 25) == 3);
    assert(SLFind(&sl, 999) == SL_NPOS);

    // 4. 头删、尾删与中间删除
    SLPopFront(&sl);
    SLPopBack(&sl);
    SLErase(&sl, 2); // 删除 25
    SLPrint(&sl);    // 10 -> 20 -> 30 -> 40 (size=4, cap=8)

    // 5. 销毁后验证可安全重复销毁与重新复用
    SLDestroy(&sl);
    SLDestroy(&sl);
    assert(SLEmpty(&sl) && SLCapacity(&sl) == 0);

    printf("All SeqList tests passed!\n");
    return 0;
}
```

---

## 五、复杂度全景与顺序表的天然短板

| 操作                      | 时间复杂度      | 空间复杂度  | 底层原因                                           |
| :------------------------ | :-------------- | :---------- | :------------------------------------------------- |
| **下标随机访问 `arr[i]`** | **$O(1)$**      | $O(1)$      | 物理内存连续，基址加偏移一步寻址                   |
| **尾插 `SLPushBack`**     | **摊还 $O(1)$** | 均摊 $O(1)$ | 偶发 2 倍扩容 $O(n)$ 拷贝，均摊后为常数            |
| **尾删 `SLPopBack`**      | **$O(1)$**      | $O(1)$      | 仅 `size--`，无需任何元素搬移                      |
| **头插 / 中间插入**       | **$O(n)$**      | $O(1)$      | 需将 `[pos, size)` 整体右移腾出空位                |
| **头删 / 中间删除**       | **$O(n)$**      | $O(1)$      | 需将 `[pos+1, size)` 整体左移覆盖                  |
| **按值查找 `SLFind`**     | **$O(n)$**      | $O(1)$      | 无序顺序表只能线性扫描（有序后可二分 $O(\log n)$） |

**顺序表的两大天然优势**：随机访问 $O(1)$，以及极佳的 **CPU 缓存局部性（Cache Locality）**——遍历连续数组时硬件预取器可以直接把相邻元素整条拉进 L1 Cache。

**顺序表的两大天然短板**：

1. **头部与中部插入/删除成本高**：每次都要成片搬运后续元素（$O(n)$）；
2. **扩容带来的拷贝与空间浪费**：异地 `realloc` 有数据拷贝成本，且 2 倍扩容最多可能闲置近一半的已分配空间。

正是为了正面破解「频繁头插/中插/中删」和「按需分配零扩容」这两大痛点，下一个数据结构——**单链表（Singly Linked List）** 应运而生。下一篇我们继续手写实现单链表！
