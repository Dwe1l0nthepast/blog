---
author: Dwe1l0nthepast
pubDatetime: 2026-12-30T06:00:00Z
title: '彻底搞懂 extern "C"：符号修饰（Name Mangling）、报错复现与 C / C++ 双向混编指南'
featured: false
draft: false
tags:
  - C++
  - C 语言
  - 编译与链接
  - ABI
series:
  name: C++
  group: 语言特性与底层机制
  groupOrder: 1
  order: 3
description: 从 C 与 C++ 符号修饰（Name Mangling）的底层差异讲起，通过 30 秒可复现的 undefined reference 报错实验与 nm / c++filt 现场抓包，彻底讲透 extern "C" 的本质原理、C++ 调用 C 与 C 调用 C++ 时 extern "C" 分别加在哪、#ifdef __cplusplus 通用头文件模板，以及全局声明陷阱、异常隔离、C 封装 C++ 类与 dlsym 插件导出等五大实战避坑点。
---

在 C 与 C++ 混合开发的项目里，你几乎一定会撞上这样一个让人抓狂的报错：

- `add.c` 明明写好了 `int add(int a, int b)`，也确实编成了 `add.o`；
- `main.cpp` 里也清清楚楚声明了 `int add(int a, int b);`，编译阶段零警告；
- 可到了最后链接这一步，链接器冷冷地甩出一句：**`undefined reference to 'add(int, int)'`**！

然后老手扫一眼代码，随手加上一句 **`extern "C"`**，报错瞬间消失。

这句看似神秘的 `extern "C"` 到底干了什么？C 调 C++ 和 C++ 调 C 时，它究竟该加在 `.c`、`.cpp` 还是 `.h` 里？本文从目标文件（`.o`）符号表切入，把 `extern "C"` 的底层机制、复现实验、双向写法和工程避坑点一次讲透。

> [!IMPORTANT]
> **先记住关于 `extern "C"` 的四条核心结论：**
>
> | 问题                                       | 一句话真相                                                                                                                              |
> | :----------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
> | **`extern "C"` 的本质是什么？**            | 告诉 **C++ 编译器**：「请按 C 语言的规则生成符号名（关闭名字修饰 Name Mangling）和语言链接属性」，让链接器能对齐 C 与 C++ 的符号。      |
> | **不加为什么会报 `undefined reference`？** | `gcc` 把 `add` 编译成符号 `add`，`g++` 默认改名成 `_Z3addii`，链接器按原始字符串比对对不上号。                                          |
> | **C 调 C++ / C++ 调 C，分别加在哪？**      | 纯 C 编译器不认识 `extern "C"`，它 **永远只加在 C++ 编译到的那一侧**：C++ 调 C 加在 C++ **声明端**，C 调 C++ 加在 C++ **定义/导出端**。 |
> | **工程上最标准的写法是什么？**             | 写在公共 `.h` 头文件里并套一层 `#ifdef __cplusplus`，**无论谁调谁，头文件写法完全一模一样**。                                           |

## Table of contents

---

## 一、为什么需要 `extern "C"`？——名字修饰（Name Mangling）的底层冲突

链接器在把多个 `.o` 目标文件拼成可执行文件时，**只认符号表（`.symtab`）里的原始字符串符号名**（关于目标文件与符号解析的完整原理，可延伸阅读 [彻底讲透链接器与加载器](/blog/posts/linkers-and-loaders-deep-dive/)）。

而 C 和 C++ 编译器生成符号名的规则截然不同：

- **C 语言不支持函数重载**：同一个作用域里不可能出现两个同名函数，所以 `gcc` 编译 `int add(int a, int b)` 后，符号表里的名字就是原封不动的 **`add`**。
- **C++ 支持函数重载、命名空间与类成员函数**：你可以同时写 `int add(int, int)` 和 `double add(double, double)`。如果符号表里都叫 `add`，链接器根本分不清调用哪一个！
  因此，`g++` 会对函数名做 **名字修饰（Name Mangling）**，把函数名长度、参数类型、命名空间等信息全部编码进符号名里（Linux x86-64 遵循 Itanium C++ ABI）：
  - `int add(int, int)` → **`_Z3addii`**（`3` 表示函数名长 3 个字符，`ii` 表示两个 `int` 参数）
  - `double add(double, double)` → **`_Z3adddd`**（`dd` 表示两个 `double` 参数）

你可以直接把同一个 `int add(int a, int b) { return a + b; }` 分别用 `gcc` 和 `g++` 编译，再用 `nm` 和 `c++filt` 亲眼验证：

```bash
gcc -c add.c   && nm add.o     # 输出: 0000000000000000 T add
g++ -c add.cpp && nm add.o     # 输出: 0000000000000000 T _Z3addii
c++filt _Z3addii               # 反解修饰名 -> 输出: add(int, int)
```

一旦把 `gcc` 编译出来的 `.o` 和 `g++` 编译出来的 `.o` 交给链接器，两边一个叫 `add`、一个找 `_Z3addii`，立刻就会撞车报错：

![C 与 C++ 混编及 extern "C"：符号修饰冲突、双向添加位置与通用头文件写法](../../assets/images/cpp-extern-c/extern-c-name-mangling-and-bidirectional.svg)

---

## 二、30 秒亲手复现：不加 `extern "C"` 怎么报错，加上为什么就好

在 Linux 终端里准备两个极简文件，亲自抓一次符号错配的「现行」。

### 2.1 复现报错代码

```c title="add.c（用 C 编译器 gcc 编译）"
int add(int a, int b) {
    return a + b;
}
```

```cpp title="main.cpp（用 C++ 编译器 g++ 编译，故意未加 extern C）"
#include <iostream>

int add(int a, int b);  // 未加 extern "C"

int main() {
    std::cout << add(2, 3) << std::endl;
    return 0;
}
```

分别编译再链接：

```bash
gcc -c add.c -o add.o        # C 编译器编译 -> 导出 add
g++ -c main.cpp -o main.o    # C++ 编译器编译 -> 请求 _Z3addii
g++ main.o add.o -o app      # 链接 -> 报错！
```

链接器直接给出经典的未定义符号错误：

```text
/usr/bin/ld: main.o: in function `main':
main.cpp:(.text+0x...): undefined reference to `add(int, int)'
collect2: error: ld returned 1 exit status
```

### 2.2 用 `nm` 现场抓包

```bash
nm add.o  | grep add
# 0000000000000000 T add          ← T 表示已定义，add.o 提供的是 add

nm main.o | grep add
#                  U _Z3addii     ← U 表示未定义，main.o 找的是 _Z3addii（对不上！）
```

### 2.3 只改 1 行修复

把 `main.cpp` 第 3 行改成：

```cpp
extern "C" int add(int a, int b);
```

重新编译 `main.cpp` 并检查符号表：

```bash
g++ -c main.cpp -o main.o
nm main.o | grep add
#                  U add          ← 现在找的也是 add 了！

g++ main.o add.o -o app && ./app
# 输出: 5
```

---

## 三、核心铁律：C++ 调用 C 和 C 调用 C++，`extern "C"` 分别加在哪？

很多人学完原理，一到实际写代码还是容易迷糊：**到底是加在调用方，还是加在实现方？**

其实只要记住一条铁律，永远不会写反：

> **纯 C 编译器（`gcc` 编译 `.c`）根本不认识 `extern "C"`，写进 `.c` 文件会直接报语法错误。所以无论谁调谁，`extern "C"` 永远只加在「C++ 编译到的那一侧」，让 C++ 主动迁就 C 的符号命名规则。**

| 混编方向       | C 那边（`gcc`）                         | C++ 那边（`g++`）                | `extern "C"` 加在哪？                              |
| :------------- | :-------------------------------------- | :------------------------------- | :------------------------------------------------- |
| **C++ 调用 C** | `add.c` 天然导出 `T add`（**不用改**）  | `main.cpp` 默认去找 `U _Z3addii` | 加在 **C++ 的函数声明处**，让它改找 `U add`        |
| **C 调用 C++** | `main.c` 天然去找 `U add`（**不用改**） | `add.cpp` 默认导出 `T _Z3addii`  | 加在 **C++ 的函数定义/导出处**，让它改导出 `T add` |

### 3.1 场景一：C++ 调用 C（加在 C++ 的声明端）

这就是上面复现过的最常见场景（比如 C++ 项目调用 `libc`、SQLite、FFmpeg、Redis `hiredis` 等纯 C 库）：

```c title="add.c（纯 C，什么都不用加）"
int add(int a, int b) {
    return a + b;
}
```

```cpp title="main.cpp（C++ 端：加在声明处）"
extern "C" int add(int a, int b);

int main() {
    return add(2, 3);
}
```

### 3.2 场景二：C 调用 C++（加在 C++ 的定义/导出端）

比如老的纯 C 项目需要调用一段新写的 C++ 算法或库。注意：**函数体内部完全可以正常写 `std::vector`、`std::sort` 等 C++ 代码**，只要把对外导出的函数接口贴上 `extern "C"` 即可：

```cpp title="add.cpp（C++ 端：加在函数定义处）"
#include <vector>

extern "C" int add(int a, int b) {
    std::vector<int> v = {a, b};
    return v[0] + v[1];
}
```

```c title="main.c（纯 C 端：什么都不用加）"
#include <stdio.h>

int add(int a, int b);

int main(void) {
    printf("%d\n", add(2, 3));
    return 0;
}
```

编译与链接命令：

```bash
g++ -c add.cpp -o add.o
gcc -c main.c  -o main.o
g++ main.o add.o -o app && ./app   # 输出: 5
```

> [!TIP]
> **注意最后一步链接命令**：C 调用 C++ 时，最后链接请用 **`g++`**（或者显式写成 `gcc main.o add.o -lstdc++`）。因为 `add.o` 内部用到了 C++ 标准库，直接用 `gcc` 链接默认不会附带 `libstdc++`，会报标准库符号未定义。

---

## 四、工程标准写法：公共头文件 `#ifdef __cplusplus` 双向通吃

在真实工程里，你几乎不会在 `.cpp` 里手写裸声明，而是提供一个**公共头文件 `add.h`**（打开系统里的 `/usr/include/stdio.h`，看到的也是这个套路）：

```c title="add.h（不管 C 调 C++ 还是 C++ 调 C，头文件完全一模一样）"
#ifndef ADD_H
#define ADD_H

#ifdef __cplusplus
extern "C" {
#endif

int add(int a, int b);
extern int g_factor;

#ifdef __cplusplus
}
#endif

#endif
```

然后 `.c` 和 `.cpp` **两边都直接 `#include "add.h"`**：

- **`gcc` 编译 `.c` 时**：未定义 `__cplusplus` 宏，预处理器自动剥掉 `extern "C" {` 和 `}`，避免 C 语法报错；
- **`g++` 编译 `.cpp` 时**：自动定义了 `__cplusplus` 宏，`extern "C" { ... }` 生效。而且按 C++ 标准规则，当 `add.cpp` 已经 `#include "add.h"` 获得了 `extern "C"` 声明后，下面写的函数定义 `int add(int a, int b) { ... }` 会 **自动继承 C 链接属性**，不必再重复写一遍 `extern "C"`。

### 顺带梳理 `extern "C"` 的三种语法形式

```cpp
// 1. 修饰单个声明
extern "C" int add(int a, int b);

// 2. 修饰一整块声明
extern "C" {
    int add(int a, int b);
    int sub(int a, int b);
}

// 3. 在 C++ 中直接包裹整个纯 C 第三方头文件（当对方忘了写 #ifdef __cplusplus 时）
extern "C" {
    #include "legacy_c_lib.h"
}
```

---

## 五、实战避坑：用 `extern "C"` 最容易踩的 5 个坑

### 坑 1：`extern "C"` 修饰的函数不能重载

既然关掉了名字修饰，下面两个函数的符号都会叫 `add`，C++ 编译器在编译期就会直接报错冲突：

```cpp
extern "C" int add(int a, int b);
extern "C" double add(double a, double b);  // ❌ 编译报错：conflicting declaration of C function
```

### 坑 2：大括号里声明全局变量，少写 `extern` 会变成「定义」！

这是 C++ 语法里极其隐蔽的一个区别：

```cpp
extern "C" int g_factor;            // ✅ 声明（不分配内存，自带 extern 语义）

extern "C" {
    int g_factor;                   // ❌ 定义！会分配内存；放进头文件被多个文件包含直接 multiple definition！
    extern int g_factor_ok;         // ✅ 在大括号内只声明全局变量，必须显式写 extern
}
```

### 坑 3：C++ 异常绝不能穿透 `extern "C"` 边界抛给 C

C 语言没有栈展开（Stack Unwinding）和 `try / catch` 机制。如果 C 调用了一个 `extern "C"` 导出的 C++ 函数，而该函数内部抛出了异常（比如 `std::bad_alloc`），异常跨过 C 边界属于未定义行为，通常直接导致进程 `std::terminate` 崩溃。

**正确做法**：在每一个导出给 C 的 `extern "C"` 函数最外层兜底拦截所有异常，转换成 C 风格的错误码返回：

```cpp
extern "C" int compute_safe(int x, int* out) {
    try {
        *out = do_cpp_work(x);
        return 0;  // 成功
    } catch (...) {
        return -1; // 转成 C 错误码，绝不让异常逃出边界
    }
}
```

### 坑 4：C 怎么调用 C++ 类？——用「不透明指针（Opaque Pointer）」包一层 C 接口

`extern "C"` 函数边界只能传 C 认识的类型（基本类型、指针、纯 C `struct`），不能直接传 `std::string`、`std::vector` 或引用 `&`。

如果想把一个 C++ 类暴露给 C（或者 Python `ctypes` / Rust / Go 等其他语言通过 FFI 调用），工业界最标准的做法是 **不透明指针封装（C Wrapper）**——LLVM C API、RocksDB C API 全是这么写的：

```c title="counter_api.h（纯 C 也能看懂的接口）"
#ifdef __cplusplus
extern "C" {
#endif

typedef struct CounterHandle CounterHandle;  // 不透明指针：C 侧只管传指针，不关心内部成员

CounterHandle* counter_create(int init);
void           counter_inc(CounterHandle* h);
int            counter_value(const CounterHandle* h);
void           counter_destroy(CounterHandle* h);

#ifdef __cplusplus
}
#endif
```

```cpp title="counter_api.cpp（C++ 侧转回真实类对象）"
#include "counter_api.h"

class Counter {
    int val_;
public:
    explicit Counter(int v) : val_(v) {}
    void inc() { ++val_; }
    int value() const { return val_; }
};

extern "C" {
CounterHandle* counter_create(int init) {
    return reinterpret_cast<CounterHandle*>(new Counter(init));
}
void counter_inc(CounterHandle* h) {
    reinterpret_cast<Counter*>(h)->inc();
}
int counter_value(const CounterHandle* h) {
    return reinterpret_cast<const Counter*>(h)->value();
}
void counter_destroy(CounterHandle* h) {
    delete reinterpret_cast<Counter*>(h);
}
}
```

### 坑 5：用 `dlopen` / `dlsym` 动态加载 C++ 插件时，也必须加 `extern "C"`

即便你的主程序和 `.so` 插件**全都是 C++ 写的**，只要用到运行时动态查找符号：

```cpp
void* fn = dlsym(handle, "create_plugin");
```

`dlsym` 是按你传入的原始字符串 `"create_plugin"` 去动态符号表里查找的！如果插件里没有给 `create_plugin` 加 `extern "C"`，它导出的是修饰后的 `_Z13create_pluginv`，`dlsym` 会直接返回 `NULL`。所以所有通过 `dlsym` 暴露的插件入口函数，一律要加 `extern "C"`。

---

## 六、速查总结

1. **`extern "C"` 解决的是链接期的符号名对齐问题**：关闭 C++ 的名字修饰（Name Mangling），让 `g++` 像 `gcc` 一样使用原始符号名（如 `add` 而非 `_Z3addii`）。
2. **加在哪里的唯一铁律**：永远只写给 C++ 编译器看——C++ 调 C 加在 C++ 声明端，C 调 C++ 加在 C++ 定义/导出端；工程上统一用 `#ifdef __cplusplus` 写在公共 `.h` 头文件里双向通吃。
3. **跨边界四条红线**：`extern "C"` 函数不可重载；大括号内声明全局变量要显式加 `extern`；C 调 C++ 链接时记得带 `libstdc++`（用 `g++` 链接）；C++ 异常必须在边界内 `try / catch` 拦截，并用不透明指针封装 C++ 类。
