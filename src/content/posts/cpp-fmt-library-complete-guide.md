---
author: Dwe1l0nthepast
pubDatetime: 2027-01-01T15:00:00Z
modDatetime: 2027-01-02T03:30:00Z
title: "现代 C++ 格式化库 {fmt} 完全教学指南：核心 API、格式语法全解、容器/时间打印与自定义类型格式化"
featured: false
draft: false
tags:
  - C++
  - fmt
  - 现代 C++
  - 开源库
series:
  name: C++
  group: 工程构建与开源生态
  groupOrder: 2
  order: 3
description: 面向 C++ 开发者的 {fmt}（v12）完整实战教程：从与 printf / std::cout 的对比切入，系统梳理核心 API 与按需头文件、8 段严格顺序的格式字符串语法、STL 容器双冒号格式、chrono 时间日期与终端配色，深入演示 format_as / ostream_formatter / fmt::formatter 三种自定义类型扩展写法，以及编译期检查、fmt::runtime、fmt::ptr 等高频避坑点。
---

在 C++ 里做字符串格式化和控制台输出，长期以来都处于两难境地：

- 用 C 语言的 **`printf`**：写法紧凑，但**不检查类型安全**（`%d` 传错参数轻则乱码、重则未定义行为崩溃），还无法扩展支持自定义结构体或 STL 容器；
- 用 C++ 标准的 **`std::cout`**：类型安全了，但一旦涉及宽度、对齐、十六进制、小数精度，代码立刻膨胀成一串 `std::setw`、`std::setfill`、`std::hex`、`std::fixed`，而且会**污染流状态**（忘了改回 `std::dec` 后面全变十六进制），性能也偏弱。

开源库 **`{fmt}`**（官方仓库 `fmtlib/fmt`）彻底终结了这个痛点——它借鉴了 Python 简洁优雅的 `{}` 语法，兼具 **编译期类型检查**、**极高的运行性能** 与 **极强的扩展性**；正因如此，**C++20 的 `std::format` 和 C++23 的 `std::print` 就是直接以 `{fmt}` 为原型收进 C++ 标准库的**。

> [!TIP]
> **还没把 `{fmt}` 接入到你的 CMake 项目里？**
> 可以先参考本专栏前两篇环境搭建指南（两种方式任选其一，装完只需两行 `find_package(fmt CONFIG REQUIRED)` + `target_link_libraries(... PRIVATE fmt::fmt)`）：
>
> - [Windows 下 vcpkg 全局模式 + CMake + Visual Studio 实战指南](/blog/posts/windows-vcpkg-classic-mode-cmake-vs-guide/)
> - [Windows 下 CMake 本地编译安装第三方库（cmake --install + CMAKE_PREFIX_PATH）完全指南](/blog/posts/windows-cmake-install-prefix-path-local-libs-guide/)

| 对比维度                  | `printf`                | `std::cout`                  | `{fmt}`                                        |
| :------------------------ | :---------------------- | :--------------------------- | :--------------------------------------------- |
| **类型安全**              | ❌ 运行期不安全         | ✅ 编译期检查                | ✅ 编译期检查格式串与参数类型                  |
| **可读性**                | 中（需记 `%lld`/`%zu`） | 差（大量操纵符且有状态污染） | **极佳（Python 风格 `{}`，无状态污染）**       |
| **性能**                  | 较快                    | 较慢                         | **极快（远超 `iostream`，通常优于 `printf`）** |
| **STL 容器 / 自定义类型** | ❌ 不支持               | 需手写大量 `operator<<`      | **开箱支持容器/时间，扩展自定义类型极简**      |
| **Unicode / 彩色输出**    | ❌ 无                   | ❌ 无                        | ✅ 原生支持列宽对齐与终端样式                  |

## Table of contents

---

## 一、5 分钟上手：按需头文件与核心 API

### 1.1 按需包含头文件速查表

为了保持极快的编译速度，`{fmt}` 把不同领域的格式化器拆分到了独立头文件中，**用到什么就包含什么**：

| 头文件                          | 提供的能力                                                                                 |
| :------------------------------ | :----------------------------------------------------------------------------------------- |
| `<fmt/base.h>` / `<fmt/core.h>` | 最核心的 `fmt::print`、`fmt::println`、`fmt::format`（基础类型）                           |
| `<fmt/format.h>`                | 完整格式化 API、`fmt::memory_buffer`、`fmt::format_to`、自定义 `formatter`                 |
| **`<fmt/ranges.h>`**            | 直接打印 **STL 容器**（`vector`、`map`、`set`、`array`）、`pair`、`tuple` 以及 `fmt::join` |
| `<fmt/chrono.h>`                | 格式化 `std::chrono::duration`、`time_point` 与 `std::tm`                                  |
| `<fmt/std.h>`                   | 格式化 `std::optional`、`std::variant`、`std::filesystem::path`、`std::thread::id` 等      |
| `<fmt/color.h>`                 | 终端前景色、背景色、加粗/下划线等样式输出                                                  |
| `<fmt/ostream.h>`               | 复用已有 `operator<<`（`fmt::ostream_formatter`）以及输出到 `std::ostream`                 |
| `<fmt/compile.h>`               | `FMT_COMPILE` 编译期展开，极致性能场景使用                                                 |

### 1.2 最常用的 5 个核心函数

```cpp
#include <cstdio>
#include <string>
#include <fmt/core.h>
#include <fmt/format.h>

int main() {
    // 1. fmt::print / fmt::println：直接打印到 stdout（println 自动补换行）
    fmt::print("Hello, {}!\n", "fmt");
    fmt::println("1 + 2 = {}", 1 + 2);

    // 也可以指定输出到 stderr 或任意 FILE*
    fmt::println(stderr, "Error code: {}", 404);

    // 2. fmt::format：格式化并返回一个 std::string
    std::string msg = fmt::format("User {} logged in (id={})", "Alice", 1001);

    // 3. fmt::arg：命名参数（适合参数较多或国际化翻译场景）
    auto s = fmt::format("{greeting}, {name}!",
                         fmt::arg("greeting", "Hi"),
                         fmt::arg("name", "C++"));

    // 4. fmt::memory_buffer + fmt::format_to：高频拼接避免反复分配 std::string
    fmt::memory_buffer buf;
    fmt::format_to(std::back_inserter(buf), "count={}, ", 42);
    fmt::format_to(std::back_inserter(buf), "status={}", "OK");
    std::string result = fmt::to_string(buf);

    // 5. fmt::ptr：安全地将任意指针格式化为十六进制地址
    int x = 10;
    fmt::println("address of x = {}", fmt::ptr(&x));
    return 0;
}
```

---

## 二、彻底吃透格式字符串语法（Format String Syntax）

格式字符串由 **普通文本** 和花括号包裹的 **替换字段** 构成。想输出字面量 `{` 或 `}`，只需双写转义为 `{{` 和 `}}`：

```cpp
fmt::println("JSON: {{\"id\": {}}}", 7); // 输出: JSON: {"id": 7}
```

### 2.1 替换字段、参数索引与“为什么前面要写冒号 `:`”

```text
{ [参数ID] [: 格式说明符] }
  ↑ 选谁     ↑ 怎么打印
```

- **省略 ID（自动编号）**：从左到右依次消费参数；
- **数字 ID（位置索引）**：按 0 起始下标选取参数，同一参数可重复使用；
- **命名 ID**：配合 `fmt::arg("name", val)` 按名称引用。

```cpp
// 1. 自动编号
fmt::println("{} + {} = {}", 1, 2, 3);                   // 1 + 2 = 3

// 2. 位置索引（可乱序、可重复引用）
fmt::println("{1}, {0}! {1}!", "world", "Hello");        // Hello, world! Hello!

// 3. 命名参数
fmt::println("{user} scored {score}",
             fmt::arg("user", "Alice"),
             fmt::arg("score", 98));                     // Alice scored 98

// 4. ❌ 不能混用自动编号与显式数字编号（编译期直接报错）
// fmt::println("{} {0}", 1, 2);
```

> [!NOTE]
> **为什么格式控制最前面必须有个冒号 `:`？**
> 冒号 `:` 是用来把 **“选哪个参数（参数 ID）”** 和 **“怎么格式化（格式说明符）”** 分开的分隔符。如果没有冒号，解析器根本分不清花括号里的内容是参数编号/参数名，还是宽度/进制规则：
>
> | 写法            | 含义                                                       | 示例与输出                                                                           |
> | :-------------- | :--------------------------------------------------------- | :----------------------------------------------------------------------------------- |
> | `{1}` vs `{:6}` | 无冒号选第 1 个参数；有冒号表示省略参数 ID、设最小宽度为 6 | `fmt::format("{1}", "A", "B")` → `"B"`；`fmt::format("[{:6}]", 42)` → `"[    42]"`   |
> | `{x}` vs `{:x}` | 无冒号取命名参数 `x`；有冒号表示按十六进制打印             | `fmt::format("{x}", fmt::arg("x", 42))` → `"42"`；`fmt::format("{:x}", 42)` → `"2a"` |
> | `{0:x}`         | 两边都写：选第 0 个参数，并按十六进制打印                  | `fmt::format("{0:x}", 42)` → `"2a"`                                                  |
>
> **一句话记住**：按默认方式打印不用冒号（`{}`、`{0}`、`{x}`）；只要写了任何格式控制规则，就算省略了参数 ID，也必须保留冒号 `:` 占位（`{:.2f}`、`{:>10}`、`{:#x}`）。

### 2.2 标准类型 8 段格式公式（必须严格按顺序！）

对于整数、浮点数、字符、字符串、`bool` 和指针，冒号 `:` 后面的所有修饰符 **必须严格按下面从左到右的顺序书写**（全部可选）：

```text
: [填充字符][对齐] [符号] [#] [0] [宽度] [.精度] [L] [类型]
   fill     align  sign   #   0   width  .prec   L   type
```

> 例如想给整数加正号、补零到 8 位、十进制输出，必须写成 `{:+08d}`，写成 `{:0+8d}` 是语法错误。

下面逐段拆解每一项的规则、完整示例和常见坑：

#### ① 填充与对齐（`[fill]align`）

| 对齐符 | 效果                       | 默认适用类型                          |
| :----- | :------------------------- | :------------------------------------ |
| `<`    | 左对齐（右侧填充）         | 字符串、字符、`bool` 等非数值类型默认 |
| `>`    | 右对齐（左侧填充）         | 整数、浮点数默认                      |
| `^`    | 居中对齐（奇数余格放右侧） | —                                     |

- 自定义填充字符 `fill` 可以是除 `{` 和 `}` 外的任意单个 Unicode 字符（如 `*`、`─`），但 **必须紧跟在 `<` / `>` / `^` 前面**，不能省略对齐符号。
- 内容宽度大于等于 `width` 时原样输出，**绝不截断**。

```cpp
// 默认对齐：数字默认右对齐，字符串默认左对齐
fmt::println("[{:6}] [{:6}]", 42, "hi");   // [    42] [hi    ]

// 显式指定左对齐、右对齐、居中对齐
fmt::println("[{:<10}]", "42");            // [42        ]
fmt::println("[{:>10}]", "42");            // [        42]
fmt::println("[{:^10}]", "42");            // [    42    ]

// 自定义填充字符（支持 ASCII 与 Unicode 字符）
fmt::println("[{:*^10}]", "42");           // [****42****]
fmt::println("[{:─^8}]", "OK");            // [───OK───]

// 超出宽度时绝不截断
fmt::println("[{:<4}]", "123456");         // [123456]
```

#### ② 正负号（`sign`，仅限有符号数值）

| 选项     | 效果                                                       | 示例（`7` 与 `-7`） |
| :------- | :--------------------------------------------------------- | :------------------ |
| `+`      | 总是输出 `+` 或 `-`                                        | `"+7 -7"`           |
| `-`      | 仅负数输出 `-`（默认）                                     | `"7 -7"`            |
| 空格 ` ` | 非负数前补一个空格，负数输出 `-`（**多行数字列对齐神器**） | `" 7 -7"`           |

```cpp
fmt::println("{:+d} {:+d}", 7, -7);   // +7 -7
fmt::println("{:-d} {:-d}", 7, -7);   // 7 -7
fmt::println("{: d} | {: d}", 7, -7); //  7 | -7

// 多行输出正负数时，用空格 sign 能让数字列自然对齐
fmt::println("{: d}", 42);            //  42
fmt::println("{: d}", -42);           // -42

// 浮点数的 -0.0 会保留负号
fmt::println("{}", -0.0);             // -0
```

#### ③ 替代形式（`#`，仅限数值）

- **整数**：为 `b`/`B`/`o`/`x`/`X` 自动加上 `0b`/`0B`/`0`/`0x`/`0X` 前缀（大小写随类型符走）。
- **浮点数**：强制输出小数点，且阻止 `g`/`G` 删除小数部分末尾的 `0`。

```cpp
// 整数：加 # 前后的进制前缀对比
fmt::println("{:x}  {:#x}  {:#X}", 42, 42, 42); // 2a  0x2a  0X2A
fmt::println("{:#b}  {:#B}  {:#o}", 42, 42, 42); // 0b101010  0B101010  052

// 浮点数：强制保留小数点 / 阻止 g 去掉末尾的 0
fmt::println("[{:.0f}] vs [{:#.0f}]", 3.0, 3.0); // [3] vs [3.]
fmt::println("[{:.4g}] vs [{:#.4g}]", 1.2, 1.2); // [1.2] vs [1.200]
```

#### ④ 符号感知补零（`0`，仅限数值）

紧贴在 `width` 前的 `0` 会把零插在符号或进制前缀（`+`/`-`/`0x`）**之后**、数字之前：

```cpp
#include <limits>

// 符号感知补零：0 插在 + 和 0x 后面
fmt::println("{:+08d}", 120);   // +0000120
fmt::println("{:#06x}", 0xfe);  // 0x00fe

// 坑点对比：同时写了对齐(<)时，标志位的 0 会被忽略（变成默认空格填充）
fmt::println("[{:<08d}]", 42);  // [42      ]
// 如果真的想用 '0' 做填充字符且左对齐，应把 0 写在对齐符 < 前面作为 fill
fmt::println("[{:0<8d}]", 42);  // [42000000]

// 对 inf / nan 不做补零，退回空格填充
fmt::println("[{:06f}]", std::numeric_limits<double>::infinity()); // [   inf]
```

#### ⑤ 最小宽度（`width`）与动态宽度

- 宽度可写死为整数，也可写成嵌套替换字段 `{}` 或 `{arg_id}` 在运行期动态传入（嵌套字段内部不能再写 `:` 格式说明符）。
- 对字符串宽度按 **Unicode 视觉列宽** 估算（中文、全角字符与常见 emoji 计为 2 列，ASCII 计为 1 列），中英混排做表格也能对齐。

```cpp
// 固定宽度
fmt::println("[{:6}] [{:6}]", 42, "hi");    // [    42] [hi    ]

// 运行时动态宽度（自动索引 & 显式位置索引）
fmt::println("[{:{}}]", 42, 6);             // [    42]
fmt::println("[{0:{1}}]", 42, 6);           // [    42]

// Unicode 视觉列宽："中文"占 4 列补 2 个空格，"ab"占 2 列补 4 个空格，等宽字体下右边框完全对齐
fmt::println("[{:6}]", "中文");             // [中文  ]
fmt::println("[{:6}]", "ab");               // [ab    ]
```

#### ⑥ 精度（`.precision`）与字符串截断

同样支持动态精度 `{:.{}f}`，含义随类型而变：

| 目标类型           | `.precision` 的含义            | 示例                                    |
| :----------------- | :----------------------------- | :-------------------------------------- |
| `e`, `E`, `f`, `F` | **小数点后** 位数              | `"{:.2f}"` (`3.14159`) → `"3.14"`       |
| `g`, `G`           | **总有效数字** 位数            | `"{:.3g}"` (`3.14159`) → `"3.14"`       |
| `a`, `A`           | 十六进制浮点尾数的小数位数     | `"{:.2a}"` (`3.5`) → `"0x1.c0p+1"`      |
| **字符串**         | **最大截取字符数（会截断！）** | `"{:.4}"` (`"hello, world"`) → `"hell"` |

> 整数、`char`、`bool` 与指针均不支持指定精度。

```cpp
// 浮点数各类精度
fmt::println("{:.2f}", 3.14159);       // 3.14        （小数点后 2 位）
fmt::println("{:.2e}", 3.14159);       // 3.14e+00    （科学计数小数点后 2 位）
fmt::println("{:.3g}", 3.14159);       // 3.14        （总有效数字 3 位）
fmt::println("{:.2a}", 3.5);           // 0x1.c0p+1   （十六进制浮点尾数 2 位）

// 字符串截断（与 width 相反，.precision 会截断超长字符串）
fmt::println("{:.4}", "hello, world"); // hell

// 动态精度 + 宽度与精度组合
fmt::println("{:.{}f}", 3.14159, 4);   // 3.1416      （精度由第 2 个参数 4 决定）
fmt::println("[{:8.2f}]", 3.14159);    // [    3.14]  （总宽 8 + 保留 2 位小数）
```

#### ⑦ 本地化（`L`，仅限数值）

配合 `std::locale` 输出地区化的千分位分隔符与小数点（不加 `L` 时默认不受 locale 影响）：

```cpp
#include <locale>

auto loc = std::locale("en_US.UTF-8");
fmt::println(loc, "无 L: {}", 1234567890);       // 无 L: 1234567890
fmt::println(loc, "有 L: {:L}", 1234567890);     // 有 L: 1,234,567,890
fmt::println(loc, "浮点: {:.2Lf}", 1234567.89);  // 浮点: 1,234,567.89
```

#### ⑧ 展示类型（`type`）

- **整数 / 字符 / `bool`**：`d`（十进制，整数默认）、`b`/`B`（二进制）、`o`（八进制）、`x`/`X`（十六进制）、`c`（按字符码点输出，不可用于 `bool`）；省略时 `bool` 输出 `true`/`false`，写 `d` 则输出 `1`/`0`。

```cpp
fmt::println("{:d} {:b} {:o} {:x} {:X}", 65, 10, 64, 255, 255); // 65 1010 100 ff FF
fmt::println("码点转字符: {:c}", 65);                           // 码点转字符: A
fmt::println("bool 默认={}, 整数={:d}", true, true);            // bool 默认=true, 整数=1
```

- **浮点数**：`f`/`F`（定点）、`e`/`E`（科学计数）、`g`/`G`（通用自动切换；大写版本让 `INF`/`NAN` 也大写）、`a`/`A`（十六进制浮点）；**省略时输出最短无损往返表示**（解析回原浮点类型逐 bit 相等）。

```cpp
#include <limits>

// 默认（最短无损往返）与各展示类型对比
fmt::println("{}", 0.1 + 0.2);      // 0.30000000000000004
fmt::println("{:.2f}", 3.14159);    // 3.14
fmt::println("{:.2e}", 1234.5);     // 1.23e+03
fmt::println("{:.4g}", 1234.5);     // 1234
fmt::println("{:a}", 3.5);          // 0x1.cp+1

// 小写 f/e/g 与大写 F/E/G 对 inf / nan 的大小写区别
double inf = std::numeric_limits<double>::infinity();
double nan = std::numeric_limits<double>::quiet_NaN();
fmt::println("{:f} {:F} | {:f} {:F}", inf, inf, nan, nan); // inf INF | nan NAN
```

- **字符串 / 字符**：`s`（纯文本）、`c`（字符）、**`?`（调试转义格式）**——排错极好用，自动加引号并转义 `\n`、`\t`、`"`：

```cpp
fmt::println("{:s} {:c}", "hi", 'A');       // hi A
fmt::println("{:?}", "tab\there\n");        // "tab\there\n"
fmt::println("{:?}", '\t');                 // '\t'
```

- **指针**：`p`（带 `0x` 的十六进制地址）。`const char*` 同时支持 `s` 与 `p`，用 `{:p}` 可以直接打印 C 字符串指针本身的地址；其他非 `void*` 指针需通过 `fmt::ptr(...)` 显式转换：

```cpp
const char* text = "hello";
fmt::println("按文本: {}", text);           // 按文本: hello
fmt::println("按地址: {:p}", text);         // 按地址: 0x7ff78ca9c0c8（实际地址每次运行不同）

int n = 42;
fmt::println("普通指针: {}", fmt::ptr(&n)); // 普通指针: 0x...
```

### 2.3 综合例子：3 行画出自适应文字框

把动态宽度、Unicode 填充字符、位置索引和居中对齐组合起来，只需 3 行代码：

```cpp
fmt::print(
    "┌{0:─^{2}}┐\n"
    "│{1: ^{2}}│\n"
    "└{0:─^{2}}┘\n",
    "", "Hello, world!", 20);
```

- `{0:─^{2}}`：取第 0 个参数 `""`，用 `─` 填充、居中、动态宽度 `{2}`（即 `20`）→ 生成 20 个 `─`；
- `{1: ^{2}}`：取第 1 个参数 `"Hello, world!"`，用空格居中填充到宽 20。

输出效果：

```text
┌────────────────────┐
│   Hello, world!    │
└────────────────────┘
```

---

## 三、进阶实战：STL 容器、时间日期、标准库类型与终端配色

### 3.1 直接打印 STL 容器与元组（`<fmt/ranges.h>`）

这是 `{fmt}` 最让人爱不释手的功能之一。容器格式说明符的核心是 **双冒号 `::` 分工**：

```text
: [n] [s | ?s] [: 元素格式说明符]
  └─ 管容器外壳 ─┘  └── 管里面每个元素 ──┘
```

- `n`：去掉容器外层的 `[` 和 `]`；
- `s` / `?s`（仅限字符容器如 `vector<char>`）：拼成普通字符串或带转义的调试字符串；
- 第二个 `:` 后面直接写单个元素的标准格式说明符（而且只要写了第二个 `:`，哪怕是空的 `{::}`，也会取消字符/字符串元素的默认引号转义）。

```cpp
#include <array>
#include <map>
#include <tuple>
#include <vector>
#include <fmt/ranges.h>

int main() {
    std::vector<int> v{10, 20, 30};
    fmt::println("{}", v);                         // [10, 20, 30]
    fmt::println("{::#x}", v);                     // [0xa, 0x14, 0x1e]
    fmt::println("{:n}", v);                       // 10, 20, 30
    fmt::println("{}", fmt::join(v, " -> "));      // 10 -> 20 -> 30

    std::vector<char> cs{'h', 'e', 'l', 'l', 'o'};
    fmt::println("{}", cs);                        // ['h', 'e', 'l', 'l', 'o']
    fmt::println("{:s}", cs);                      // "hello"
    fmt::println("{:?s}", std::vector<char>{'h', 'e', 'l', 'l', 'o', '\n'}); // "hello\n"
    fmt::println("{::}", cs);                      // [h, e, l, l, o]
    fmt::println("{::d}", cs);                     // [104, 101, 108, 108, 111]

    // 去外层括号 + 控制每个元素保留 2 位小数
    std::array<double, 2> nums{3.14159, 2.71828};
    fmt::println("{:n:.2f}", nums);                // 3.14, 2.72

    std::map<std::string, int> scores{{"Alice", 95}, {"Bob", 88}};
    fmt::println("{}", scores);                    // {"Alice": 95, "Bob": 88}

    std::tuple<int, double, const char*> t{1, 3.14, "ok"};
    fmt::println("{}", t);                         // (1, 3.14, "ok")
}
```

### 3.2 时间与日期格式化（`<fmt/chrono.h>`）

支持 `std::tm`、`std::chrono::time_point` 和 `std::chrono::duration`，格式符与 `strftime` 高度一致：

```cpp
#include <chrono>
#include <fmt/chrono.h>

int main() {
    using namespace std::chrono;

    // 1. 格式化当前时间（UTC；本地时间可用 fmt::localtime）
    auto now = system_clock::now();
    fmt::println("UTC: {:%Y-%m-%d %H:%M:%S}", now);
    fmt::println("简写: {:%F %T}", now); // %F == %Y-%m-%d, %T == %H:%M:%S

    // 2. 格式化时间段 duration（%Q 数值，%q 单位；浮点 duration 支持精度）
    auto elapsed = 125ms;
    fmt::println("elapsed = {}, 拆分: {:%Q} ({:%q})", elapsed, elapsed, elapsed);
    // elapsed = 125ms, 拆分: 125 (ms)

    duration<double> dsec(1.23456);
    fmt::println("浮点时长: {:.2}", dsec); // 浮点时长: 1.23s

    // 3. 常用格式符与补齐修饰符（默认补零，%- 不补零，%_ 补空格）
    std::tm t{};
    t.tm_year = 2027 - 1900;
    t.tm_mon = 0;   // 1 月
    t.tm_mday = 5;
    t.tm_hour = 9;
    t.tm_min = 7;
    t.tm_sec = 3;
    t.tm_wday = 2;  // 星期二
    fmt::println("{:%F %T} | {:%R} | {:%a %A}", t, t, t); // 2027-01-05 09:07:03 | 09:07 | Tue Tuesday
    fmt::println("默认=[{:%m/%d}] 去零=[{:%-m/%-d}] 补空格=[{:%_m/%_d}]", t, t, t);
    // 默认=[01/05] 去零=[1/5] 补空格=[ 1/ 5]
}
```

### 3.3 格式化其他现代标准库类型（`<fmt/std.h>`）

```cpp
#include <filesystem>
#include <optional>
#include <thread>
#include <variant>
#include <fmt/std.h>

int main() {
    std::optional<int> a = 42, b = std::nullopt;
    fmt::println("a={}, b={}", a, b); // a=optional(42), b=none

    std::variant<int, std::string> var = "hello";
    fmt::println("var={}", var);      // var=variant("hello")

    std::filesystem::path p = "D:/bitecode/C/Queue-ds";
    fmt::println("path={}", p);       // path="D:/bitecode/C/Queue-ds"

    fmt::println("tid={}", std::this_thread::get_id()); // tid=9556（实际线程 ID）
}
```

### 3.4 终端彩色与样式输出（`<fmt/color.h>`）

写命令行工具或测试输出时非常提神：

```cpp
#include <fmt/color.h>

int main() {
    fmt::print(fg(fmt::color::lime_green) | fmt::emphasis::bold,
               "[PASS] All tests succeeded!\n");

    fmt::print(fg(fmt::color::white) | bg(fmt::color::crimson),
               "[ERROR] Failed to open file: {}\n", "config.json");

    // 用 fmt::styled 只给一句话里的某个参数上色
    fmt::println("Status: {}",
                 fmt::styled("WARNING", fg(fmt::color::gold) | fmt::emphasis::underline));
}
```

---

## 四、让自定义类型支持 `{fmt}` 的 3 种方式（由简到全）

想让自己的 `enum class` 或 `struct` 也能直接 `fmt::println("{}", obj)`，有三种渐进式写法：

### 方式 1（最简单，1 行代码）：定义 `format_as`

如果你的类型可以直接映射成一个已有可格式化类型（如 `int` 或 `fmt::string_view`），在**与该类型相同的命名空间**下写一个 `format_as` 函数即可（依赖 ADL 自动查找），并且会自动继承目标类型的全部格式说明符：

```cpp
#include <fmt/format.h>

namespace app {

enum class Status { Ok = 200, NotFound = 404 };

// 方式 A：映射为字符串，自动支持 {:>10} 等字符串对齐格式
fmt::string_view format_as(Status s) {
    switch (s) {
        case Status::Ok:       return "OK";
        case Status::NotFound: return "NOT_FOUND";
    }
    return "UNKNOWN";
}

// 方式 B：如果想按底层整数打印，只需：
// auto format_as(Status s) { return fmt::underlying(s); }

} // namespace app

int main() {
    fmt::println("[{:^12}]", app::Status::NotFound); // [ NOT_FOUND  ]
}
```

### 方式 2（兼容老代码，1 行代码）：复用已有 `operator<<`

老项目里的类已经写好了 `operator<<` 时，只需包含 `<fmt/ostream.h>` 并继承 `fmt::ostream_formatter`：

```cpp
#include <ostream>
#include <fmt/ostream.h>

struct Date {
    int year, month, day;

    friend std::ostream& operator<<(std::ostream& os, const Date& d) {
        return os << d.year << '-' << d.month << '-' << d.day;
    }
};

template <>
struct fmt::formatter<Date> : fmt::ostream_formatter {};

int main() {
    fmt::println("Today is {}", Date{2027, 1, 1}); // Today is 2027-1-1
}
```

### 方式 3（完全掌控）：特化 `fmt::formatter<T>`

需要自定义格式控制符，或者想把结构体的多字段直接高效写入输出缓冲区时，特化 `fmt::formatter<T>`。

- **偷懒技巧（推荐）**：如果不需要新格式符，只希望自动支持标准字符串的填充、对齐和宽度（如 `{:>8}`、`{:*^9}`），直接继承 `fmt::formatter<fmt::string_view>`，无需手写 `parse`：

```cpp
#include <fmt/format.h>

enum class Color { Red, Green, Blue };

template <>
struct fmt::formatter<Color> : fmt::formatter<fmt::string_view> {
    // parse 直接继承自 formatter<fmt::string_view>
    auto format(Color c, fmt::format_context& ctx) const {
        fmt::string_view name = "unknown";
        switch (c) {
            case Color::Red:   name = "Red";   break;
            case Color::Green: name = "Green"; break;
            case Color::Blue:  name = "Blue";  break;
        }
        return fmt::formatter<fmt::string_view>::format(name, ctx);
    }
};

int main() {
    fmt::println("[{:>8}] [{:*^9}]", Color::Blue, Color::Green);
    // [    Blue] [**Green**]
}
```

- **完全自定义**：需要支持专属格式符时，自己实现 `constexpr auto parse(...)` 与 `auto format(...) const`：

```cpp
#include <fmt/format.h>

struct Point {
    double x, y;
};

template <>
struct fmt::formatter<Point> {
    char presentation = 'c'; // 'c': 括号格式 (x, y)，'b': 方括号格式 [x, y]

    constexpr auto parse(fmt::format_parse_context& ctx) {
        auto it = ctx.begin(), end = ctx.end();
        if (it != end && (*it == 'c' || *it == 'b')) {
            presentation = *it++;
        }
        if (it != end && *it != '}') {
            throw fmt::format_error("invalid format for Point");
        }
        return it;
    }

    // ⚠️ 注意：format 成员函数必须带 const！
    auto format(const Point& p, fmt::format_context& ctx) const {
        if (presentation == 'b') {
            return fmt::format_to(ctx.out(), "[{:.2f}, {:.2f}]", p.x, p.y);
        }
        return fmt::format_to(ctx.out(), "({:.2f}, {:.2f})", p.x, p.y);
    }
};

int main() {
    Point pt{3.14159, 2.71828};
    fmt::println("{}", pt);    // (3.14, 2.72)
    fmt::println("{:b}", pt);  // [3.14, 2.72]
}
```

---

## 五、编译期检查、`fmt::runtime` 与 4 个高频避坑点

### 5.1 编译期检查 vs 运行期动态格式串

`{fmt}` 默认要求格式字符串是 **编译期常量**，从而在编译阶段直接拦截格式错误：

```cpp
fmt::println("{:d}", "not a number"); // ❌ 编译期直接报错！
```

但如果格式字符串本身来自用户输入、数据库或配置文件（运行时才能确定），必须显式用 **`fmt::runtime(...)`** 包一层（此时格式错误会在运行期抛出 `fmt::format_error` 异常）：

```cpp
std::string user_fmt = "val = {}";
fmt::println(fmt::runtime(user_fmt), 42); // ✅ 合法
```

### 5.2 极致性能加速：`FMT_COMPILE`

在热点循环或高性能日志场景中，包含 `<fmt/compile.h>` 并用 `FMT_COMPILE(...)` 包装格式串，可在编译期将格式串直接展开为等价的手写拼接代码，实现零格式解析开销：

```cpp
#include <fmt/compile.h>

std::string s = fmt::format(FMT_COMPILE("id={}, score={:.1f}"), 42, 98.5);
```

### 5.3 日常最常踩的 4 个坑

1. **打印 `std::vector` 报错 `type_is_unformattable_for<std::vector<int>, char>`**：
   只包含了 `<fmt/core.h>`，补上 **`#include <fmt/ranges.h>`** 即可：
   ```cpp
   #include <vector>
   #include <fmt/ranges.h> // 漏掉它打印 vector 会编译失败

   std::vector<int> v{1, 2, 3};
   fmt::println("{}", v);  // [1, 2, 3]
   ```
2. **直接打印非 `void*` 指针（如 `int* p`）编译失败**：
   `{fmt}` 刻意禁止隐式格式化非 `void*` 指针（防止忘记解引用或误打指针地址），想打印地址请显式写 **`fmt::ptr(p)`**：
   ```cpp
   int x = 10;
   int* p = &x;
   // fmt::println("{}", p);          // ❌ 编译报错：禁止直接格式化 int*
   fmt::println("{}", fmt::ptr(p));   // ✅ 输出十六进制地址 0x...
   ```
3. **自定义 `fmt::formatter<T>::format` 忘记加 `const`**：
   新版 `{fmt}` 与 C++20 `std::format` 均要求 `format(...)` 为 `const` 成员函数，漏写会触发晦涩的模板约束报错：
   ```cpp
   // ❌ auto format(const Point& p, fmt::format_context& ctx)
   auto format(const Point& p, fmt::format_context& ctx) const // ✅ 必须加 const
   ```
4. **Windows MSVC 中文输出乱码或编译报错**：
   确保源文件保存为 UTF-8 编码并开启 `/utf-8` 选项（通过 CMake 链接 `fmt::fmt` 时会自动传递 `/utf-8`，无需手动配置）。

---

## 六、延伸：`{fmt}` 与 C++20 `std::format` / C++23 `std::print`

如果你已经学会 `{fmt}`，切到 C++20 / C++23 标准库几乎是无缝迁移——核心格式语法（`{}`、8 段公式、容器、时间）完全一脉相承：

| 特性              | `{fmt}`                                                          | C++20 `std::format` / C++23 `std::print` |
| :---------------- | :--------------------------------------------------------------- | :--------------------------------------- |
| **最低 C++ 标准** | **C++11 就能用**                                                 | 需 C++20 / C++23 及较新标准库实现        |
| **核心格式语法**  | 完全一致                                                         | 完全一致                                 |
| **特色扩展**      | `format_as`、`<fmt/color.h>`、`FMT_COMPILE`、`fmt::arg` 命名参数 | 标准库零外部依赖                         |
| **更新节奏**      | 迭代快、性能持续领跑                                             | 随编译器标准库版本更新                   |

**官方参考文档（建议收藏）：**

- 官方首页与快速入门：[https://fmt.dev/latest/](https://fmt.dev/latest/)
- 格式语法速查手册：[https://fmt.dev/latest/syntax.html](https://fmt.dev/latest/syntax.html)
- 完整 API 参考：[https://fmt.dev/latest/api.html](https://fmt.dev/latest/api.html)
