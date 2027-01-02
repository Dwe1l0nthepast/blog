---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T13:32:00Z
title: "C/C++ 内存操作五剑客速查手册：memcpy、memmove、memcmp、memchr、memset 详解与避坑指南"
featured: false
draft: false
tags:
  - C语言
  - C++
  - 内存管理
  - 系统级编程
  - 标准库
series:
  name: C 语言
  order: 3
description: 对照 cplusplus.com <cstring> 官方参考文档编写的五大标准 mem* 内存函数完整速查与实战手册：涵盖 memcpy、memmove、memcmp、memchr、memset 的函数签名、参数语义、返回值、与 str* 家族的本质区别、memmove 重叠拷贝手写实现、memcmp padding/小端序大坑、memset 按字节填充与死存储消除安全清零，以及 C11/C23 与现代 C++ 替代对照。
---

```c
#include <string.h>  // C 语言标准头文件（函数在全局命名空间）
#include <cstring>   // C++ 标准头文件（函数在 std:: 命名空间）
```

- **核心定位**：直接按 **原始字节**（`unsigned char`）批量操作任意连续内存块，完全无视数据类型与 `'\0'` 终止符。
- **核心复杂度**：5 个函数均为线性时间 **$O(n)$**（现代 libc / MSVC CRT 底层普遍使用 SIMD / AVX2 向量化指令，实际吞吐极高）。
- **三条铁律**：① 长度参数 `num` 永远是 **字节数**（`count * sizeof(T)`），不是元素个数；② 传入无效指针或越界长度直接触发未定义行为（UB）；③ **C++ 中仅允许用于 Trivially Copyable**（可平凡拷贝）类型，严禁用于 `std::string`、`std::vector` 或含虚表的对象。
- **一句话选型**：确定不重叠的块拷贝用 `memcpy` · 可能重叠用 `memmove` · 按字节比对用 `memcmp` · 二进制搜索字节用 `memchr` · 按字节填充用 `memset`。

## Table of contents

---

## 一、五大 `mem*` 函数一图速查表

> 对照 [cplusplus.com — `<cstring>`](https://cplusplus.com/reference/cstring/)，汇总 ISO C89 起标配的全部 5 个内存操作函数，便于日常随时回查。

| 函数          | 标准函数签名（C / C++）                                                          | 返回值                            | 复杂度 | 一句话说明与核心注意事项                                         |
| :------------ | :------------------------------------------------------------------------------- | :-------------------------------- | :----- | :--------------------------------------------------------------- |
| **`memcpy`**  | `void* memcpy(void* dst, const void* src, size_t num);`                          | `dst`                             | $O(n)$ | 极速拷贝 `num` 字节；**源与目标内存严禁重叠（重叠是 UB）**       |
| **`memmove`** | `void* memmove(void* dst, const void* src, size_t num);`                         | `dst`                             | $O(n)$ | 安全拷贝 `num` 字节；**允许源与目标内存重叠**（按地址方向择向）  |
| **`memcmp`**  | `int memcmp(const void* p1, const void* p2, size_t num);`                        | `< 0` / `0` / `> 0`               | $O(n)$ | 按**无符号字节**比较前 `num` 字节；**慎用于含 padding 的结构体** |
| **`memchr`**  | C：`void* memchr(const void* ptr, int val, size_t num);`<br>C++：双 `const` 重载 | 首个匹配字节指针，找不到返 `NULL` | $O(n)$ | 在前 `num` 字节中查找 `(unsigned char)val` 首次出现位置          |
| **`memset`**  | `void* memset(void* ptr, int val, size_t num);`                                  | `ptr`                             | $O(n)$ | 将前 `num` 字节逐字节设为 `(unsigned char)val`；**按字节填！**   |

### `mem*` 家族 vs `str*` 家族的本质分界

| 对比维度        | `mem*` 家族（`memcpy` / `memcmp` / `memchr` 等）            | `str*` 家族（`strcpy` / `strcmp` / `strchr` 等） |
| :-------------- | :---------------------------------------------------------- | :----------------------------------------------- |
| **停止条件**    | 严格执行满 **`num` 字节**（`memcmp`/`memchr` 提前命中即停） | 遇到 **`'\0'`** 立即停止                         |
| **内嵌 `'\0'`** | **完全支持**，适合二进制协议帧、结构体、图片/网络包         | 被 `'\0'` 截断，仅限 C 风格文本字符串            |
| **边界安全性**  | 显式传入字节数 `num`，更可控                                | 无上限扫描（如 `strcpy` 极易缓冲区溢出）         |

---

## 二、`memcpy` 详解：高速块拷贝与类型双关

```c
// C99 起在原型中使用 restrict 明确声明 dst 与 src 不可重叠
void* memcpy(void* restrict destination, const void* restrict source, size_t num);
```

- **参数与返回值**：从 `source` 拷贝恰好 `num` 字节到 `destination`，返回 `destination` 原指针（方便链式传参）。
- **三大必知细节**：
  1. **严禁内存重叠**：若 `[dst, dst + num)` 与 `[src, src + num)` 存在任何字节交集，行为未定义（部分架构的 SIMD 实现会倒序批量读写，直接破坏数据）——只要不能 100% 保证不重叠，一律改用 `memmove`；
  2. **拷贝 C 字符串别忘 `+ 1`**：`memcpy(dst, src, strlen(src) + 1)` 才会连同末尾 `'\0'` 一起拷过去；
  3. **合法的类型双关（Type Punning）**：想把 `float` 的 IEEE 754 原始比特位读进 `uint32_t`，直接写 `*(uint32_t*)&f` 违反严格别名规则（Strict Aliasing UB）；用 **`memcpy(&bits, &f, sizeof(bits))`** 是 C 与 C++11–17 中**完全合乎标准**的写法，现代编译器会自动优化成零开销单条寄存器指令（C++20 起还可用 `std::bit_cast`）。

```c title="memcpy：结构体拷贝、带 '\0' 拷贝与合法浮点位级读取"
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    char name[32];
    int age;
} Person;

int main(void) {
    // 1. 拷贝字符串（注意 +1 拷走 '\0'）与整个结构体
    Person p1 = {0};
    const char* src = "Pierre de Fermat";
    memcpy(p1.name, src, strlen(src) + 1);
    p1.age = 46;

    Person p2;
    memcpy(&p2, &p1, sizeof(Person));
    printf("p2: %s, %d\n", p2.name, p2.age);

    // 2. 合法类型双关：读取 float 1.0f 的 IEEE 754 位表示 (0x3F800000)
    float f = 1.0f;
    uint32_t bits = 0;
    memcpy(&bits, &f, sizeof(bits));
    printf("1.0f bits = 0x%08X\n", bits);
    return 0;
}
```

---

## 三、`memmove` 详解：允许重叠拷贝的底层原理与手写实现

```c
void* memmove(void* destination, const void* source, size_t num);
```

标准定义 `memmove` 的拷贝效果 **如同先拷贝到一个临时中转缓冲区，再拷回 `destination`**——因此源与目标内存无论如何重叠，结果都绝对正确。

### 3.1 为什么不真的开辟临时缓冲区？双方向拷贝原理

实际上 `memmove` 只需比较 `dst` 与 `src` 的相对位置即可零额外内存完成：

```
情况 A：dst < src（向左搬移 / 前向重叠）—— 必须「从低地址 → 高地址」正向拷：
  src:      [ A | B | C | D ]
  dst:  [ . | . | . | . ]        先拷 A 到 dst[0]，不会覆盖还没读的 B、C、D

情况 B：dst > src（向右搬移 / 后向重叠）—— 必须「从高地址 → 低地址」逆向拷：
  src:  [ A | B | C | D ]
  dst:      [ . | . | . | . ]    必须先拷 D 到 dst[3]，若正向先拷 A 会把原 B 盖掉！
```

### 3.2 标准手写参考与典型数组移位用法

```c title="手写 my_memmove 与重叠区间右移实战"
#include <stdio.h>
#include <string.h>

void* my_memmove(void* dst, const void* src, size_t num) {
    unsigned char* d = (unsigned char*)dst;
    const unsigned char* s = (const unsigned char*)src;
    if (d == s || num == 0) return dst;

    if (d < s) {
        // 目标在左侧：从前向后拷
        for (size_t i = 0; i < num; ++i) {
            d[i] = s[i];
        }
    } else {
        // 目标在右侧（可能重叠）：从后向前拷
        for (size_t i = num; i > 0; --i) {
            d[i - 1] = s[i - 1];
        }
    }
    return dst;
}

int main(void) {
    // 1. cplusplus.com 经典重叠拷贝示例
    char str[] = "memmove can be very useful......";
    my_memmove(str + 20, str + 15, 11);
    puts(str);  // memmove can be very very useful.

    // 2. 在数组下标 1 处插入新元素：将 [1..3] 整体右移 1 格
    int arr[5] = {10, 20, 30, 40, 0};
    memmove(&arr[2], &arr[1], 3 * sizeof(int));
    arr[1] = 15;
    for (int i = 0; i < 5; ++i) printf("%d ", arr[i]);  // 10 15 20 30 40
    putchar('\n');
    return 0;
}
```

> [!NOTE]
> 现代编译器与 libc 中的 `memmove` 和 `memcpy` 在无重叠分支下几乎共用同一套 SIMD 机器码，**性能差距微乎其微**；只要存在重叠可能（例如同一数组内的插入、删除、滑动窗口搬移），毫不犹豫地用 `memmove`。

---

## 四、`memcmp` 详解：无符号字节比较与四大隐蔽陷阱

```c
int memcmp(const void* ptr1, const void* ptr2, size_t num);
```

- **逐字节无符号比较**：从第 0 字节起把两侧都按 **`unsigned char`** 比较，遇到第一个不等字节立即返回：
  - **`< 0`**：首个不等字节 `p1[i] < p2[i]`；
  - **`== 0`**：全部 `num` 字节完全一致（`num == 0` 也返回 `0`）；
  - **`> 0`**：首个不等字节 `p1[i] > p2[i]`。

> [!WARNING]
> **切勿写成 `if (memcmp(a, b, n) == -1)` 或 `== 1`！** 标准**只保证符号（负 / 零 / 正）**，不保证返回值一定是 `-1` 或 `+1`（很多实现直接返回字节差值 `a[i] - b[i]`）。永远只写 `== 0`、`!= 0`、`< 0`、`> 0`。

### 必须避开的 4 个经典大坑

| 坑点                        | 原因说明                                                                                                                                        | 正确做法                                                 |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------- |
| **1. 结构体对齐 padding**   | 成员间可能存在未初始化的填充垃圾字节（见 [从 CPU 总线到内存对齐](/blog/posts/from-cpu-bus-to-memory-alignment/)），字段全等也可能 `memcmp != 0` | 逐字段比较，或初始化前统一 `memset(&s, 0, sizeof(s))`    |
| **2. 浮点 `-0.0` 与 `NaN`** | `+0.0` 与 `-0.0` 数学相等但符号位字节不同，`memcmp` 会判不等                                                                                    | 浮点数比较用数值运算符或容差 `fabs(a - b) < eps`         |
| **3. 小端序比整数大小**     | x86-64 小端序把低位字节放在低地址，`0x00000100 (256)` 首字节是 `0x00`，`memcmp` 会判它**小于** `0x00000001 (1)`！                               | 小端序下 `memcmp` 仅能对整数**判等**，不能用于比大小     |
| **4. 密码/Token 校验**      | `memcmp` 遇首个不等字节立刻返回，存在 **时序侧信道攻击**（Timing Attack）风险                                                                   | 密钥/HMAC 校验使用恒定时间比对函数（如 `CRYPTO_memcmp`） |

```c title="memcmp：含 '\0' 二进制对比、无符号字节解释与小端序演示"
#include <stdint.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    // 1. 含内嵌 '\0' 的二进制数据：strcmp 会在 '\0' 误判相等，memcmp 准确区分
    const char buf1[6] = {'a', 'b', '\0', '1', '2', '3'};
    const char buf2[6] = {'a', 'b', '\0', '9', '9', '9'};
    printf("strcmp=%d, memcmp=%d\n", strcmp(buf1, buf2), memcmp(buf1, buf2, 6));

    // 2. 按 unsigned char 比较：0xFF (255) > 0x01 (1)
    const unsigned char hi = 0xFF, lo = 0x01;
    printf("0xFF vs 0x01 -> %d (>0)\n", memcmp(&hi, &lo, 1));

    // 3. 小端序下 memcmp 比较整数大小会得出反直觉结果
    uint32_t big = 256;    // 小端字节: 00 01 00 00
    uint32_t small = 1;    // 小端字节: 01 00 00 00
    printf("memcmp(256, 1) = %d (小端首字节 0x00 < 0x01!)\n",
           memcmp(&big, &small, sizeof(uint32_t)));
    return 0;
}
```

---

## 五、`memchr` 详解：带边界的二进制字节搜索

```c
// C 语言声明（仅 1 个版本）
void* memchr(const void* ptr, int value, size_t num);

// C++ <cstring> 声明（2 个重载，保持 const 正确性）
const void* memchr(const void* ptr, int value, size_t num);
void*       memchr(void* ptr,       int value, size_t num);
```

- **语义**：在 `[ptr, ptr + num)` 内逐字节查找 `(unsigned char)value` 的**首次出现位置**；找到返回指向该字节的指针，否则返回 `NULL` / `nullptr`。
- **相比 `strchr` 的两大不可替代优势**：
  1. **支持二进制流与搜索 `'\0'` 本身**：例如在网络协议帧中定位分隔符 `'\n'` 或帧尾标记 `0x7E`，不会因中途出现 `0x00` 而中断；
  2. **自带上界 `num` 防越界**：在不可信的定长缓冲区里安全求字符串长度（手写安全版 `strnlen`），永远不会越界读崩。

```c title="memchr：二进制协议帧定界与安全有界 strnlen 实现"
#include <stddef.h>
#include <stdio.h>
#include <string.h>

// 利用 memchr 实现带长度上限的安全 strnlen（绝不越界扫描）
size_t safe_strnlen(const char* s, size_t max_len) {
    const void* nul = memchr(s, '\0', max_len);
    return nul ? (size_t)((const char*)nul - s) : max_len;
}

int main(void) {
    // 1. 在含内嵌 '\0' 的二进制帧中搜索帧结束符 0x7E
    const unsigned char frame[] = {0x01, 0x00, 0xAA, 0x7E, 0xFF};
    const unsigned char* pos = (const unsigned char*)memchr(frame, 0x7E, sizeof(frame));
    if (pos != NULL) {
        printf("found 0x7E at offset %td\n", pos - frame);  // offset 3
    }

    // 2. 无 '\0' 结尾的定长缓冲区安全测长
    const char raw[4] = {'H', 'T', 'T', 'P'};
    printf("safe_strnlen(raw, 4) = %zu\n", safe_strnlen(raw, sizeof(raw)));  // 4
    return 0;
}
```

---

## 六、`memset` 详解：按字节填充误区与敏感数据安全清零

```c
void* memset(void* ptr, int value, size_t num);
```

将 `ptr` 起始的 `num` 个字节全部写入 `(unsigned char)value`，并返回 `ptr`。

### 6.1 经典误区：`memset(arr, 1, sizeof(arr))` 为什么不是全 1？

因为 `memset` 把 **`value` 截断为单个字节**后重复写满每一个字节。对 4 字节 `int` 数组而言：

| 写法                          | 每个字节的值 | 实际拼出的 32 位 `int` 值       | 结论                                                       |
| :---------------------------- | :----------- | :------------------------------ | :--------------------------------------------------------- |
| `memset(a, 0, sizeof(a))`     | `0x00`       | `0x00000000` = **`0`**          | ✅ 安全清零                                                |
| `memset(a, -1, sizeof(a))`    | `0xFF`       | `0xFFFFFFFF` = **`-1`**（补码） | ✅ 算法题常用初始化为 `-1`                                 |
| `memset(a, 0x3f, sizeof(a))`  | `0x3F`       | `0x3F3F3F3F` = **`1061109567`** | ✅ 最短路经典 `INF`（满足 `INF + INF` 不溢出！）           |
| **`memset(a, 1, sizeof(a))`** | `0x01`       | **`0x01010101` = `16843009`**   | ❌ **绝不是 `1`！** 填任意非 0/-1 值请用循环或 `std::fill` |

### 6.2 安全隐患：编译器死存储消除（DSE）把密码清零优化没了

在函数末尾写 `memset(secret_key, 0, sizeof(secret_key)); return;` 时，由于 `secret_key` 随后不再被读取，开启 `-O2` 的编译器会判定该 `memset` 属于**死存储（Dead Store）**并**整行静默删除**，导致明文密钥残留在栈内存中！

- **C23 标准解法**：使用 **`memset_explicit(secret_key, 0, sizeof(secret_key))`**；
- **现有跨平台解法**：C11 Annex K `memset_s` / Windows `SecureZeroMemory` / Linux glibc `explicit_bzero` / 通过 `volatile unsigned char*` 指针逐字节清零。

### 6.3 C++ 红线：绝对不要对非平凡对象调用 `memset` / `memcpy`

对 `std::string`、`std::vector` 或带有虚函数（`vptr`）的 C++ 类执行 `memset(&obj, 0, sizeof(obj))`：

- 会把内部指向堆内存的指针直接抹成 `nullptr` 造成内存泄漏；
- 会把虚表指针 `vptr` 抹成空指针，后续调用虚函数直接段错误崩溃（详见 [C++ 对象模型探秘](/blog/posts/cpp-virtual-inheritance-and-vtable-internals/)）。
- 在 C++ 模板代码中若要调用 `memcpy`/`memset`，务必先加静态断言：**`static_assert(std::is_trivially_copyable_v<T>);`**！

```c title="memset：0 / -1 / 0x3f / 1 的字节展开对照与防优化安全清零"
#include <stdio.h>
#include <string.h>

// 防编译器死存储消除（DSE）的便携安全清零函数（C23 起可直接用 memset_explicit）
void secure_zero(void* ptr, size_t n) {
    volatile unsigned char* p = (volatile unsigned char*)ptr;
    while (n--) {
        *p++ = 0;
    }
}

int main(void) {
    int a[4];

    memset(a, 0, sizeof(a));
    printf("val=0    -> a[0] = %d (0x%08X)\n", a[0], (unsigned)a[0]);

    memset(a, -1, sizeof(a));
    printf("val=-1   -> a[0] = %d (0x%08X)\n", a[0], (unsigned)a[0]);

    memset(a, 0x3f, sizeof(a));
    printf("val=0x3f -> a[0] = %d (0x%08X)\n", a[0], (unsigned)a[0]);

    memset(a, 1, sizeof(a));  // 典型误区：变成 0x01010101 = 16843009
    printf("val=1    -> a[0] = %d (0x%08X)\n", a[0], (unsigned)a[0]);

    char secret[16] = "s3cr3t_token";
    secure_zero(secret, sizeof(secret));
    printf("after secure_zero, secret[0]=%d\n", (int)secret[0]);
    return 0;
}
```

---

## 七、现代 C（C11/C23）演进与现代 C++ 首选替代对照

写纯 C / 系统底层代码时，五大 `mem*` 函数仍是基石；但在**现代 C++** 工程中，STL 泛型算法不仅类型安全、支持非平凡对象，而且对平凡类型会自动在底层退化为同样高速的 `memcpy` / `memmove` / `memset`！

| C89 经典函数 | C11 / C23 标准演进                              | 常见 POSIX/GNU 扩展     | 现代 C++ 推荐替代                                             |
| :----------- | :---------------------------------------------- | :---------------------- | :------------------------------------------------------------ |
| `memcpy`     | `memcpy_s`（C11）、`memccpy`（C23）             | `mempcpy`（返尾后指针） | `std::copy` / `std::copy_n`；类型双关用 C++20 `std::bit_cast` |
| `memmove`    | `memmove_s`（C11）                              | —                       | `std::copy` / `std::copy_backward` / C++20 `std::shift_left`  |
| `memcmp`     | —                                               | `CRYPTO_memcmp`（恒时） | `std::equal` / `std::ranges::equal` / C++20 默认 `operator==` |
| `memchr`     | —                                               | `memrchr`、`memmem`     | `std::find` / `std::string_view::find`                        |
| `memset`     | `memset_s`（C11）、**`memset_explicit`**（C23） | `explicit_bzero`        | `std::fill` / `std::fill_n` / 聚合清零 `T obj{};`             |

---

## 八、高频避坑总检表

| 避坑项                          | 一句话提醒                                                                                        |
| :------------------------------ | :------------------------------------------------------------------------------------------------ |
| **长度漏乘 `sizeof(T)`**        | `int a[10]` 传 `10` 只处理前 10 字节（2.5 个 `int`），永远传 `sizeof(a)` 或 `n * sizeof(T)`       |
| **把 `sizeof(ptr)` 当数组长度** | 数组退化为指针后 `sizeof(ptr)` 仅 8 字节（64 位），函数参数中必须额外传 `size_t len`              |
| **`memcpy` 用在同数组移位**     | 只要源和目标来自同一块缓冲区，一律改用 `memmove`                                                  |
| **`num == 0` 传 `NULL` 指针**   | C99/C11 仍视 `memcpy(NULL, NULL, 0)` 为 UB（可能误导编译器消除后续判空），调用前先判 `if (n > 0)` |
| **用 `memset(a, 1, ...)` 填 1** | `memset` 按字节填；除 `0`、`-1`、`0x3f` 外，多字节数值数组请用循环或 `std::fill`                  |
| **对 C++ 非平凡类用 `mem*`**    | 破坏构造/析构/虚表指针；先用 `std::is_trivially_copyable_v<T>` 静态把关                           |

---

## 参考资料

1. [cplusplus.com — `<cstring>` 官方参考总览](https://cplusplus.com/reference/cstring/)
2. [cplusplus.com — `memcpy` 参考文档](https://cplusplus.com/reference/cstring/memcpy/)
3. [cplusplus.com — `memmove` 参考文档](https://cplusplus.com/reference/cstring/memmove/)
4. [cplusplus.com — `memcmp` 参考文档](https://cplusplus.com/reference/cstring/memcmp/)
5. [cplusplus.com — `memchr` 参考文档](https://cplusplus.com/reference/cstring/memchr/)
6. [cplusplus.com — `memset` 参考文档](https://cplusplus.com/reference/cstring/memset/)
7. 站内关联阅读：[从 CPU 总线到内存对齐](/blog/posts/from-cpu-bus-to-memory-alignment/)、[C++ 对象模型探秘](/blog/posts/cpp-virtual-inheritance-and-vtable-internals/)、[std::string 速查手册](/blog/posts/cpp-stl-string-complete-guide/)
