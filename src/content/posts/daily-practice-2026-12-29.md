---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T13:20:00Z
title: "日常练习 #02（2026-12-29）：打印整数每一位、冒泡排序、交换一维数组与汉明距离"
featured: false
draft: false
tags:
  - 数据结构
  - 算法
  - 日常练习
  - 位运算
  - C语言
series:
  name: 数据结构与算法日常练习
  order: 2
description: 《数据结构与算法日常练习》第 2 期打卡记录：整理今日手写的 4 道经典 C 语言基础题——打印一个数的每一位（do-while 逆序与递归正序 + INT_MIN 无符号防溢出）、冒泡排序（swapped 早停优化与稳定性）、交换两个等长一维数组（数组传参退化铁律），以及两个整数二进制位不同个数（unsigned 异或防算术右移死循环与 Brian Kernighan 极速抹 1 算法）。
---

承接 [日常练习 #01（2026-12-26）](/blog/posts/daily-practice-2026-12-26/)，今天（2026-12-29）第 2 期共完成 4 道扎实的 C 语言基础练习：**打印一个数的每一位**、**冒泡排序**、**【一维数组】交换数组** 与 **两个整数二进制位不同个数**。

别看题目基础，这四道题恰好把 C 语言最容易被忽视的四个底层功底串成一线：**`do-while` 与 `INT_MIN` 无符号防溢出**、**排序早停与稳定性**、**数组传参指针退化**，以及 **有符号右移死循环与 Brian Kernighan 位运算加速**。先看四题核心要点速览图：

![日常练习 #02 核心原理速览图解](../../assets/images/daily-practice-2026-12-29/four-exercises-visual.svg)

---

## 一、打印一个数的每一位

### 1. 题目要求

给定一个整数 `num`，将其十进制下的每一位依次打印出来（支持低位到高位逆序输出，也常考高位到低位正序输出）。

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法（C 语言，低位 → 高位逆序）：**

```c
#include <stdio.h>
#include <stdlib.h>

void printfeverybit(int num) {
    do {
        int res = num % 10;
        num /= 10;
        printf("%d ", res);
    } while (num);
}

int main(void) {
    printfeverybit(31408597);
}
```

> [!TIP]
> **点赞初版亮点**：直接用上了上一期总结的 **`do { ... } while (num);`**，哪怕传入 `0` 也能稳稳打印出 `0`，不会出现 `while (num)` 直接跳过导致空输出的边界 Bug！

**进阶规范写法（兼容负数与 `INT_MIN` 防溢出 + 补充高位正序递归版）：**

```c
#include <stdio.h>

// 写法 A：迭代版（低位 → 高位逆序输出，如 3140 -> 0 4 1 3）
void printDigitsReverse(int num) {
    // 关键：用无符号取反处理负数，彻底规避 -INT_MIN 有符号溢出（UB）
    unsigned int u = (num < 0) ? (0u - (unsigned int)num) : (unsigned int)num;
    if (num < 0) {
        printf("- ");
    }

    do {
        printf("%u ", u % 10u);
        u /= 10u;
    } while (u > 0u);
    putchar('\n');
}

// 写法 B：递归版（高位 → 低位正序输出，如 3140 -> 3 1 4 0）
static void printUnsignedForward(unsigned int u) {
    if (u >= 10u) {
        printUnsignedForward(u / 10u);
    }
    printf("%u ", u % 10u);
}

void printDigitsForward(int num) {
    unsigned int u = (num < 0) ? (0u - (unsigned int)num) : (unsigned int)num;
    if (num < 0) {
        printf("- ");
    }
    printUnsignedForward(u);
    putchar('\n');
}

int main(void) {
    printDigitsReverse(31408597); // 输出：7 9 5 8 0 4 1 3
    printDigitsForward(31408597); // 输出：3 1 4 0 8 5 9 7
    return 0;
}
```

> [!NOTE]
> **改进了什么？**
> ① **负数与 `INT_MIN` 防溢出**：C 语言中 `-123 % 10` 为 `-3`，直接拆位会打出 `-3 -2 -1`；而如果写成 `num = -num`，遇到 32 位最小负数 `INT_MIN`（`-2147483648`）会触发有符号整数溢出（未定义行为）。用 `0u - (unsigned int)num` 转成无符号数后，所有 32 位整数无一例外安全通吃；② **精准命名**：英语中十进制数位叫 `digit`，二进制位才叫 `bit`（与第 4 题呼应）；③ 补充了面试更常考的 **高位到低位正序递归写法**；④ 移除未使用的 `<stdlib.h>` 并补齐换行与 `return 0;`。

### 3. 复杂度分析

- **迭代逆序版**：时间 **$O(\log_{10} n)$**，空间 **$O(1)$**；
- **递归正序版**：时间 **$O(\log_{10} n)$**，递归栈空间 **$O(\log_{10} n)$**（32 位整数最多递归 10 层，极轻量）。

---

## 二、冒泡排序

### 1. 题目要求

给定一个无序整型数组 `arr` 及其长度 `size`，通过相邻元素两两比较交换，原地将其排列为升序数组。

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法（C 语言）：**

```c
#include <stdio.h>
#include <stdlib.h>

void bubblesort(int arr[], int size) {
    for (int i = 0; i < size - 1; ++i) {
        for (int j = 0; j < size - 1 - i; ++j) {
            if (arr[j] > arr[j + 1]) {
                int t = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = t;
            }
        }
    }
}

int main(void) {
    int arr[] = {5, 3, 6, 7, 1, 2, 8, 9, 0, 4};
    bubblesort(arr, 10);
    for (int i = 0; i < 10; ++i) {
        printf("%d ", arr[i]);
    }
}
```

**进阶规范写法（`swapped` 早停优化 + 边界防护 + 消除魔数）：**

```c
#include <stdbool.h>
#include <stddef.h>
#include <stdio.h>

void bubbleSort(int arr[], size_t size) {
    if (arr == NULL || size <= 1) {
        return; // 防空指针，且杜绝 size == 0 时 size - 1 无符号下溢！
    }

    for (size_t i = 0; i < size - 1; ++i) {
        bool swapped = false;
        for (size_t j = 0; j < size - 1 - i; ++j) {
            // 严格大于（>）而非 >=，保证冒泡排序是「稳定排序」
            if (arr[j] > arr[j + 1]) {
                int tmp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = tmp;
                swapped = true;
            }
        }
        // 整趟扫描未发生任何交换，说明数组已完全有序，立刻提前结束！
        if (!swapped) {
            break;
        }
    }
}

int main(void) {
    int arr[] = {5, 3, 6, 7, 1, 2, 8, 9, 0, 4};
    size_t size = sizeof(arr) / sizeof(arr[0]);

    bubbleSort(arr, size);
    for (size_t i = 0; i < size; ++i) {
        printf("%d ", arr[i]);
    }
    putchar('\n');
    return 0;
}
```

> [!NOTE]
> **改进了什么？**
> ① **加入 `swapped` 标志位实现早停**：面对本身已有序或接近有序的数组，第 1 趟零交换即可 `break`，把最好时间复杂度从 $O(n^2)$ 直接优化到 **$O(n)$**；② **防空与防无符号下溢**：改用 `size_t` 后必须提前拦截 `size <= 1`，否则 `size == 0` 时 `size - 1` 会回绕成 `SIZE_MAX` 引发灾难性越界；③ **`main` 中用 `sizeof(arr) / sizeof(arr[0])` 替代魔数 `10`**，后续增删测试元素时永不漏改。

### 3. 要点复盘

- **为什么外层 `size - 1` 趟、内层 `size - 1 - i` 次？**
  每完成一趟冒泡，待排区间最大的元素就会被「沉底」固定到右侧末尾；排好 $n - 1$ 个元素后，剩下的最后 1 个元素自然已在正确位置。内层减去 `i` 可以跳过尾部已经排好的有序区，且保证访问 `arr[j + 1]` 绝不越界。
- **稳定性**：因为仅在 `arr[j] > arr[j + 1]` 时才交换，相等元素的相对前后顺序不会被打破，因此冒泡排序是 **原地稳定排序**。
- **复杂度**：最坏 / 平均时间 **$O(n^2)$**，加早停优化后最好时间 **$O(n)$**，空间 **$O(1)$**。

---

## 三、【一维数组】交换数组

### 1. 题目要求

给定两个长度相同的一维数组 `arr1` 和 `arr2`，交换这两个数组中对应位置的所有元素内容。

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法（C 语言）：**

```c
#include <stdio.h>
#include <stdlib.h>

void swapArraysSameSize(int arr1[], int arr2[], int size) {
    for (int i = 0; i < size; i++) {
        int tmp = arr1[i];
        arr1[i] = arr2[i];
        arr2[i] = tmp;
    }
}

int main(void) {
    int arr1[] = {1, 2, 3, 4, 5};
    int arr2[] = {6, 7, 8, 9, 10};
    int size = sizeof(arr1) / sizeof(arr1[0]);
    swapArraysSameSize(arr1, arr2, size);
}
```

**进阶规范写法（防空与自交换剪枝 + 交换结果打印验证）：**

```c
#include <stddef.h>
#include <stdio.h>

void swapArraysSameSize(int arr1[], int arr2[], size_t size) {
    if (arr1 == NULL || arr2 == NULL || arr1 == arr2 || size == 0) {
        return; // 防空指针，且同一个数组自交换直接跳过
    }

    for (size_t i = 0; i < size; ++i) {
        int tmp = arr1[i];
        arr1[i] = arr2[i];
        arr2[i] = tmp;
    }
}

static void printArray(const char* name, const int arr[], size_t size) {
    printf("%s: ", name);
    for (size_t i = 0; i < size; ++i) {
        printf("%d ", arr[i]);
    }
    putchar('\n');
}

int main(void) {
    int arr1[] = {1, 2, 3, 4, 5};
    int arr2[] = {6, 7, 8, 9, 10};
    size_t size = sizeof(arr1) / sizeof(arr1[0]);

    swapArraysSameSize(arr1, arr2, size);
    printArray("arr1", arr1, size); // 输出：arr1: 6 7 8 9 10
    printArray("arr2", arr2, size); // 输出：arr2: 1 2 3 4 5
    return 0;
}
```

### 3. 要点复盘：C 语言数组的两个高频底线

1. **为什么必须在函数外面算 `sizeof(arr1) / sizeof(arr1[0])` 再传 `size`？**
   C 语言中数组作为函数参数传递时会 **退化（Array Decay）为首元素指针 `int*`**！如果在 `swapArraysSameSize` 内部写 `sizeof(arr1) / sizeof(arr1[0])`，在 64 位机器上算出来的永远是 `sizeof(int*) / sizeof(int) = 8 / 4 = 2`，而不是实际数组长度。你的初版直接把 `size` 放在 `main` 里计算再传入，非常规范！
2. **为什么不能直接写 `arr1 = arr2` 或用异或交换？**
   - 栈上定义的静态数组名代表固定内存块的首地址常量，**不是可修改的左值**，无法像指针那样 $O(1)$ 互换指向（只有 `malloc` 出来的两个堆指针 `int *p1, *p2` 才可以直接交换指针本身）；
   - 有人喜欢炫技用异或交换 `a ^= b; b ^= a; a ^= b;`，但一旦 `arr1 == arr2`（自交换）就会 **把整个数组全部清零**！老老实实用 `tmp` 临时变量既安全可读，现代编译器还会自动优化为寄存器交换。

- **复杂度**：时间 **$O(n)$**，空间 **$O(1)$**。

---

## 四、两个整数二进制位不同个数（汉明距离 / LeetCode 461）

### 1. 题目要求

给定两个 32 位整数 `x` 和 `y`，求它们在二进制补码表示中，有多少个对应位（bit）是不同的（该数值在信息论中称为 **汉明距离，Hamming Distance**）。

- 示例：`x = 3 (0011₂)`，`y = 5 (0101₂)` → 第 1、2 位不同，返回 `2`。

### 2. 代码对比：初版写法 vs Brian Kernighan 极速版

**我的初版写法（C 语言，逐位右移统计）：**

```c
#include <stdio.h>
#include <stdlib.h>

int diff(int x, int y) {
    unsigned int z = (unsigned int)x ^ (unsigned int)y;
    int cnt = 0;
    while (z) {
        if (z & 1) ++cnt;
        z >>= 1;
    }
    return cnt;
}

int main(void) {
    int res = diff(3, 5);
    printf("%d", res);
}
```

> [!TIP]
> **必须狠狠点赞初版的神级防坑意识：**
> 第 5 行你主动写出了 **`unsigned int z = (unsigned int)x ^ (unsigned int)y;`**！
> 如果新手直接写成 `int z = x ^ y;`，一旦传入一正一负（例如 `diff(-1, 0)`），`z` 的最高符号位是 `1`（负数）；而在 C 语言中对负数做右移 `z >>= 1` 通常执行 **算术右移（高位补 `1`）**，`z` 会永远卡在 `-1 (0xFFFFFFFF)`，**直接陷入死循环**！转成 `unsigned int` 后强制执行 **逻辑右移（高位补 `0`）**，负数边界瞬间完美通关！

**进阶优化写法（Brian Kernighan 算法：`z &= (z - 1)` 逐个抹掉最低位 `1`）：**

```c
#include <stdio.h>

// 计算两整数的汉明距离（对应 LeetCode 461）
int hammingDistance(int x, int y) {
    unsigned int z = (unsigned int)x ^ (unsigned int)y;
    int cnt = 0;

    // 每次操作直接消除 z 二进制中最右侧的 1，有几个 1 就只循环几次！
    while (z != 0u) {
        z &= (z - 1u);
        ++cnt;
    }
    return cnt;
}

int main(void) {
    printf("diff(3, 5)   = %d\n", hammingDistance(3, 5));   // 2
    printf("diff(-1, 0)  = %d\n", hammingDistance(-1, 0));  // 32（验证负数安全）
    return 0;
}
```

### 3. 要点复盘：为什么 `z & (z - 1)` 能精准抹掉最右边的 `1`？

随便写一个二进制数观察借位规律，一秒就能看透：

```text
z         = 1 0 1 0 0   （最右边的 1 在第 2 位）
z - 1     = 1 0 0 1 1   （向该 1 借位：它变 0，右边所有的 0 全变 1，左边不变！）
─────────────────────
z & (z-1) = 1 0 0 0 0   （最右边的 1 被精准抹零，其余高位原封不动！）
```

- **性能对比**：
  - 初版逐位右移：如果 `x = 0`、`y = INT_MIN (0x80000000)`，虽然只有 **1 位不同**，逐位右移仍要老老实实右移 **32 轮**；
  - **Brian Kernighan 算法**：循环次数 **严格等于不同位的个数 $k$**——上面那个例子 **只循环 1 轮** 就直接返回 `1`！
- **延伸应用**：
  - 判断一个正整数 `n` 是否是 **2 的幂**（二进制里恰好只有 1 个 `1`）：一行搞定 `n > 0 && (n & (n - 1)) == 0`！
  - 工程硬件指令加速：GCC/Clang 可直接调内置函数 `__builtin_popcount(z)`（C++20 标准库为 `<bit>` 中的 `std::popcount(z)`），在现代 x86/ARM CPU 上编译为单条硬件 `POPCNT` 指令，$O(1)$ 完成计数。

---

## 今日复盘汇总

| 题目                  | 核心技巧 / 底层原理                  | 时间复杂度                  | 空间复杂度           | 关键避坑点                                       |
| :-------------------- | :----------------------------------- | :-------------------------- | :------------------- | :----------------------------------------------- |
| **1. 打印整数每一位** | `do-while` 逆序 / 递归正序拆位       | $O(\log_{10} n)$            | $O(1)$ / $O(\log n)$ | 负数用 `0u - (unsigned)num` 防 `INT_MIN` 溢出    |
| **2. 冒泡排序**       | 相邻比较沉底 + `swapped` 早停        | 最坏 $O(n^2)$ / 最好 $O(n)$ | $O(1)$               | 用 `>` 保稳定性；拦截 `size <= 1` 防无符号下溢   |
| **3. 交换一维数组**   | 外部 `sizeof` 算长度 + 借 `tmp` 交换 | $O(n)$                      | $O(1)$               | 数组传参退化为指针；拒用异或交换防自交换清零     |
| **4. 二进制不同位数** | 异或找不同 + `z &= (z - 1)` 抹 1     | $O(k)$（$k \le 32$）        | $O(1)$               | 务必转 `unsigned int` 异或，防负数算术右移死循环 |
