---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T05:00:00Z
title: "C++ 现代日志库 spdlog 实战指南：日志级别、格式定制、文件轮转、多 Sink 组合与外部 fmt 防冲突"
featured: false
draft: false
tags:
  - C++
  - spdlog
  - 日志系统
  - CMake
  - 开源库
series:
  name: C++
  group: 工程构建与开源生态
  groupOrder: 2
  order: 5
description: 面向 C++ 开发者的 spdlog（v1.17）实战全解：从与 std::cout / printf 的工程对比切入，彻底讲清外部 {fmt} 冲突原理与 SPDLOG_FMT_EXTERNAL 无冲突安装方案，并围绕 5 大核心实战场景——6 级彩色日志、set_pattern 格式定制、基础/轮转/按天文件日志、Logger + 多 Sink 组合、刷盘策略与编译期零开销源码定位宏——给出完整可运行代码与 4 个亲测避坑点。
---

写算法题或小 Demo 时，用 `std::cout` 和 `printf` 打印调试信息完全够用；可一旦写稍微正经一点的 C++ 项目，原始标准输出很快就会捉襟见肘：

- **没有日志级别**：调试信息、普通状态和致命错误全混在一起，上线前只能手动注释或满屏删 `cout`；
- **没有时间戳与线程信息**：排查线上故障或并发问题时，完全不知道哪条输出发生在什么时候、来自哪个线程；
- **多线程打印互相撕裂**：两个线程同时写 `std::cout << a << b << endl`，输出会交错拼成乱码；
- **无法自动落盘与防爆盘**：写文件要自己管理文件句柄、刷新缓冲区、按文件大小滚动删除旧日志或按天切分。

**`spdlog`** 是目前 C++ 社区最流行、上手最快的开源日志库——它底层直接复用 **`{fmt}`** 的 `{}` 格式化语法（如果你看过本专栏上一篇 [{fmt} 完全教学指南](/blog/posts/cpp-fmt-library-complete-guide/)，就已经掌握了它 80% 的用法），同时具备多线程安全、极高吞吐与极简 API。

| 对比维度       | `std::cout` / `printf`      | `spdlog`                                                      |
| :------------- | :-------------------------- | :------------------------------------------------------------ |
| **分级过滤**   | ❌ 无（只能手动注释或写宏） | ✅ 6 个标准级别，支持运行期切换与编译期零开销裁剪             |
| **多线程安全** | ❌ 多次 `<<` 输出会交错乱行 | ✅ `_mt` 系列原生线程安全，单条日志原子输出                   |
| **文件管理**   | ❌ 需手写文件轮转与切分     | ✅ 内置普通文件、大小轮转（防爆盘）、按天切分                 |
| **多目标输出** | ❌ 需手写封装               | ✅ 一个 `logger` 可挂多个 `sink`（控制台 + 文件各设不同级别） |
| **格式化体验** | 繁琐或不安全                | ✅ 原生 `{fmt}` 语法，编译期类型检查，可直出 STL 容器         |

## Table of contents

---

## 一、安装与接入：先避开最经典的「外部 `{fmt}` 冲突坑」

### 1.1 为什么 `spdlog` 会和外部 `{fmt}` 冲突？

`spdlog` 默认在自己源码里打包了一份内置的 `{fmt}`（放在 `include/spdlog/fmt/bundled/`，对应选项 `SPDLOG_FMT_EXTERNAL=OFF`）。

如果你**只用 `spdlog`**，完全不会出事；但只要**同一个项目里既单独装了外部 `{fmt}`（例如 `fmt 12.2.1`），又使用了内置版 `spdlog`**，哪怕把它们装在两个完全不同的文件夹下，只要在同一个 `.cpp` 里同时 `#include <fmt/core.h>` 和 `#include <spdlog/spdlog.h>`，依然会撞车：

1. **头文件宏撞车**：两份 `{fmt}` 共用相同的保护宏与工具宏（`FMT_VERSION`、`FMT_FORMAT_H_`、`FMT_CORE_H_`、`FMT_STRING`），先包含的那份会直接屏蔽后一份的头文件展开；
2. **命名空间 `namespace fmt` 撞车**：内置 `{fmt}` 依然位于顶层 `namespace fmt`（只是内联子命名空间版本不同，如 `fmt::v11` vs `fmt::v12`），为你自定义类型写的 `fmt::formatter<T>` 往往只对其中一份生效；
3. **链接期重复符号 / ODR 违背**：若两份主版本相同而编译宏不同，链接时极易触发 `LNK2005` 重定义错误。

**唯一正解：让 `spdlog` 与你的项目共用同一份外部 `{fmt}`！**

### 1.2 两种无冲突安装方式

#### 方式 A：包管理器安装（最省事，自动对齐版本）

- **Windows（`vcpkg`）**：
  ```powershell
  vcpkg install spdlog
  ```
  `vcpkg` 会自动打开外部 `{fmt}` 选项，并一并安装版本严格匹配的 `fmt`（详细环境配置见 [Windows 下 vcpkg 全局模式实战指南](/blog/posts/windows-vcpkg-classic-mode-cmake-vs-guide/)）。
- **Linux（Ubuntu / Debian）**：
  ```bash
  sudo apt install libspdlog-dev
  ```

#### 方式 B：源码手动编译安装（`-DSPDLOG_FMT_EXTERNAL=ON`）

假设你已经按 [CMake 本地编译安装指南](/blog/posts/windows-cmake-install-prefix-path-local-libs-guide/) 把 `fmt` 装到了 `D:\libs`（或 Linux 的 `/usr/local`），编译 `spdlog` 时显式开启 **`-DSPDLOG_FMT_EXTERNAL=ON`** 即可复用同一份 `fmt`（且不会安装冗余的 `bundled/` 副本）：

```bat title="Windows（在 x64 Native Tools Command Prompt for VS 中执行）"
cd /d C:\Users\你的用户名\Desktop\code\spdlog-1.17.0
cmake -S . -B build -G "Ninja Multi-Config" -DCMAKE_CXX_STANDARD=17 -DCMAKE_PREFIX_PATH=D:/libs -DSPDLOG_FMT_EXTERNAL=ON -DSPDLOG_BUILD_EXAMPLE=OFF -DSPDLOG_BUILD_TESTS=OFF
cmake --build build --config Debug
cmake --build build --config Release
cmake --install build --config Debug --prefix D:\libs
cmake --install build --config Release --prefix D:\libs
```

```bash title="Linux（任意普通终端执行）"
cd ~/code/spdlog-1.17.0
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_STANDARD=17 -DSPDLOG_FMT_EXTERNAL=ON -DSPDLOG_BUILD_EXAMPLE=OFF -DSPDLOG_BUILD_TESTS=OFF
cmake --build build -j
sudo cmake --install build   # 或 --prefix ~/libs
```

> [!TIP]
> 如果你的项目已经全面开启 **C++20** 且不想引入外部 `{fmt}`，也可以在编译 `spdlog` 时改传 **`-DSPDLOG_USE_STD_FORMAT=ON`**，让 `spdlog` 直接使用 C++20 标准库的 `<format>`。

### 1.3 CMake 两行接入

```cmake title="CMakeLists.txt"
find_package(spdlog CONFIG REQUIRED)
target_link_libraries(main PRIVATE spdlog::spdlog)
```

- 推荐链接编译版静态库 **`spdlog::spdlog`**（只编一次，工程增量编译极快），而不是纯头文件版 `spdlog::spdlog_header_only`；
- 当使用外部 `{fmt}` 时，`spdlog::spdlog` 会通过 `PUBLIC` 依赖自动带入 `fmt::fmt`（含头文件路径与 MSVC 的 `/utf-8` 选项）。

---

## 二、场景 1：开箱即用的 6 个日志级别

`spdlog` 内置 6 个标准日志级别（从低到高，外加一个 `off` 表示完全静默）：

| 级别枚举                  | 便捷调用                | 典型用途                                     |
| :------------------------ | :---------------------- | :------------------------------------------- |
| `spdlog::level::trace`    | `spdlog::trace(...)`    | 最细粒度的函数进出、循环内部追踪             |
| `spdlog::level::debug`    | `spdlog::debug(...)`    | 开发期变量值、中间状态排查                   |
| `spdlog::level::info`     | `spdlog::info(...)`     | **默认级别**，记录关键生命周期与正常业务事件 |
| `spdlog::level::warn`     | `spdlog::warn(...)`     | 异常但可恢复的情况（重试、阈值告警、降级）   |
| `spdlog::level::err`      | `spdlog::error(...)`    | 操作失败、请求出错、文件打不开               |
| `spdlog::level::critical` | `spdlog::critical(...)` | 不可恢复的致命错误（即将退出或宕机）         |
| `spdlog::level::off`      | —                       | 关闭全部日志输出                             |

```cpp title="基础分级输出 + 共用外部 fmt 直接打印容器"
#include <vector>
#include <fmt/ranges.h>
#include <spdlog/spdlog.h>

int main() {
    // 默认级别是 info（trace 和 debug 默认不会打印），开发调试时调低到 trace
    spdlog::set_level(spdlog::level::trace);

    spdlog::trace("最细粒度追踪: {}", 1);
    spdlog::debug("调试变量: x = {}", 42);
    spdlog::info("服务启动，端口: {}", 8080);
    spdlog::warn("内存占用偏高: {:.1f}%", 85.6);
    spdlog::error("打开文件失败: {}", "config.json");
    spdlog::critical("致命错误，准备退出");

    // 因为与外部 {fmt} 共用同一套格式化器，引入 <fmt/ranges.h> 后可直接打印 STL 容器！
    std::vector<int> v{1, 1, 2, 3, 5, 8, 13, 21};
    spdlog::info("vector = {}", v);
    return 0;
}
```

---

## 三、场景 2：自定义日志格式（`set_pattern`）

默认的日志格式类似 `[2027-01-02 12:20:55.497] [info] 服务启动，端口: 8080`。你可以用 `spdlog::set_pattern(...)`（或针对单个 logger 调用 `logger->set_pattern(...)`）自由定制：

```cpp
// %Y-%m-%d %H:%M:%S.%e 时间(精确到毫秒) | %^...%$ 上色区间 | %l 级别 | %t 线程ID | %v 正文
spdlog::set_pattern("[%Y-%m-%d %H:%M:%S.%e] [%^%l%$] [tid %t] %v");

spdlog::info("自定义格式输出，状态: {}", "OK");
// 输出示例：[2027-01-02 12:20:55.500] [info] [tid 936] 自定义格式输出，状态: OK
```

### 常用格式占位符速查表

| 占位符                    | 含义                                              | 示例                        |
| :------------------------ | :------------------------------------------------ | :-------------------------- |
| `%Y-%m-%d %H:%M:%S.%e`    | 年-月-日 时:分:秒.毫秒（`%f` 为微秒）             | `2027-01-02 12:20:55.500`   |
| `%^` 与 `%$`              | 终端彩色渲染的起止区间                            | `[%^%l%$]` 只给级别上色     |
| `%l` / `%L`               | 日志级别全称 / 单字母缩写                         | `info` / `I`                |
| `%n`                      | Logger 的注册名称                                 | `multi`                     |
| `%t` / `%P`               | 线程 ID / 进程 ID                                 | `936` / `14280`             |
| `%s` / `%g` / `%#` / `%!` | 源文件名 / 完整路径 / 行号 / 函数名（需用大写宏） | `main.cpp:42`               |
| `%v`                      | 实际日志正文                                      | `服务启动，端口: 8080`      |
| `%+`                      | **`spdlog` 内置默认完整格式**（用于恢复默认）     | `[时间] [名称] [级别] 正文` |

---

## 四、场景 3：写日志到文件（3 种高频文件 Logger）

先记一个命名后缀规律：`spdlog` 里所有工厂函数和 Sink 都分两种版本：

- **`_mt`**（multi-threaded）：内部加锁，**多线程安全**，日常开发**默认用它**；
- **`_st`**（single-threaded）：无锁，仅限严格单线程场景。

三种最常用的文件日志器：

```cpp title="普通文件 / 大小轮转 / 按天切分"
#include <spdlog/spdlog.h>
#include <spdlog/sinks/basic_file_sink.h>
#include <spdlog/sinks/rotating_file_sink.h>
#include <spdlog/sinks/daily_file_sink.h>

void DemoFileLoggers() {
    // 1. 普通单文件（默认追加写入；传第 3 个参数 true 表示启动时清空重写）
    auto basic = spdlog::basic_logger_mt("basic", "logs/app.log");
    basic->info("普通文件日志: {}", 100);

    // 2. 按大小滚动轮转（工程最常用，防止日志撑爆磁盘）
    //    单个文件上限 5 MB，最多保留 3 个历史备份（rotating.1.log ~ rotating.3.log）
    auto rot = spdlog::rotating_logger_mt(
        "rot", "logs/rotating.log", 1024 * 1024 * 5, 3);
    rot->warn("轮转文件日志: {}", 200);

    // 3. 按天定时切分（每天 00:00 自动创建带日期后缀的新文件，如 daily_2027-01-02.log）
    auto daily = spdlog::daily_logger_mt("daily", "logs/daily.log", 0, 0);
    daily->error("按天切分日志: {}", 300);

    // 在项目其他文件里，可以直接按注册名取回已有 logger，无需层层传参
    if (auto same_rot = spdlog::get("rot")) {
        same_rot->info("通过 spdlog::get(\"rot\") 获取并写入");
    }
}
```

> [!NOTE]
> `spdlog` 在打开 `logs/app.log` 时会自动创建不存在的父目录 `logs/`，不需要提前手动 `mkdir`。

---

## 五、场景 4：核心架构——1 个 Logger + 多个 Sink（控制台 + 文件同时输出）

理解 `spdlog` 架构只需要记住这一张关系图：

```text
全局 Registry（按名称管理所有 Logger）
 └── Logger（如 "multi"，设总过滤级别：debug）
      ├── Sink 1: stdout_color_sink_mt（设过滤级别：info）  --> 控制台只看关键信息
      └── Sink 2: rotating_file_sink_mt（设过滤级别：debug）--> 文件留存完整调试现场
```

**核心过滤规则**：一条日志必须**同时通过 `Logger` 级别和目标 `Sink` 级别**才会被输出。因此要让某个 Sink 收到 `debug` 日志，**`Logger` 自身的级别必须不高于 `debug`**！

```cpp title="生产标配：控制台看 info+，文件留存 debug+"
#include <memory>
#include <spdlog/spdlog.h>
#include <spdlog/sinks/stdout_color_sinks.h>
#include <spdlog/sinks/rotating_file_sink.h>

void InitGlobalLogger() {
    auto console_sink = std::make_shared<spdlog::sinks::stdout_color_sink_mt>();
    console_sink->set_level(spdlog::level::info);   // 控制台只显示 info 及以上，不刷屏

    auto file_sink = std::make_shared<spdlog::sinks::rotating_file_sink_mt>(
        "logs/app.log", 1024 * 1024 * 5, 3);
    file_sink->set_level(spdlog::level::debug);     // 文件把 debug 细节全部记下来

    auto logger = std::make_shared<spdlog::logger>(
        "app", spdlog::sinks_init_list{console_sink, file_sink});

    // 关键：Logger 总级别必须 <= 所有 Sink 中最低的级别（这里是 debug）
    logger->set_level(spdlog::level::debug);
    logger->flush_on(spdlog::level::err);

    // 设为全局默认后，项目任意处直接调 spdlog::info(...) 就会同时走这两个 Sink！
    spdlog::set_default_logger(logger);
}

int main() {
    InitGlobalLogger();

    spdlog::debug("这条 debug 只进文件，不刷控制台");
    spdlog::info("这条 info 同时出现在控制台和文件里");
    spdlog::error("这条 error 会立刻 flush 到磁盘");

    spdlog::shutdown();  // 退出前优雅刷新并关闭全部 logger
    return 0;
}
```

---

## 六、场景 5：刷盘策略、编译期零开销源码定位宏与异步日志

### 6.1 防止程序崩溃丢日志（刷盘策略）

为了性能，文件 Sink 写入时默认会先进入内存缓冲区。如果程序在关键报错后马上崩溃，缓冲区里的最后几条日志可能还没来得及写入磁盘！通常配合以下三条策略：

```cpp
#include <chrono>

// 1. 遇到 error 或 critical 立刻刷盘（最常用，几乎零性能损耗）
spdlog::flush_on(spdlog::level::err);

// 2. 后台每隔 3 秒自动刷盘一次（适合长时间运行的服务进程）
spdlog::flush_every(std::chrono::seconds(3));

// 3. 程序正常退出前调用，统一刷新缓冲区并释放后台线程/文件句柄
spdlog::shutdown();
```

### 6.2 大写宏：自动打印 `[文件名:行号]` + 编译期零开销裁剪

直接调用 `spdlog::info(...)` 是普通函数调用，**拿不到源码文件名和行号**（`%s`、`%#` 会是空的）。

想要自动打印源码位置，同时让低于阈值的 `TRACE` / `DEBUG` 日志在 **Release 编译期直接被彻底抹掉（连参数里的耗时函数都不会执行）**，使用 `spdlog` 的大写宏：

```cpp title="大写宏 + SPDLOG_ACTIVE_LEVEL 编译期裁剪"
// ⚠️ 必须在 #include <spdlog/spdlog.h> 之前定义（更推荐写进 CMakeLists.txt 的 target_compile_definitions）
#define SPDLOG_ACTIVE_LEVEL SPDLOG_LEVEL_DEBUG

#include <spdlog/spdlog.h>

int main() {
    spdlog::set_level(spdlog::level::trace);
    spdlog::set_pattern("[%H:%M:%S.%e] [%^%l%$] [%s:%#] %v");

    // 低于 SPDLOG_ACTIVE_LEVEL：预处理阶段直接展开成空语句，零运行时开销！
    SPDLOG_TRACE("不会被编译，也不会输出");

    // 大于等于 SPDLOG_ACTIVE_LEVEL：自动捕获 __FILE__ 和 __LINE__
    SPDLOG_DEBUG("带行号的 debug: val = {}", 7);
    SPDLOG_INFO("带行号的 info: {}", "hello macro");
    SPDLOG_ERROR("带行号的 error");
    return 0;
}
```

实际输出：

```text
[12:20:55.538] [debug] [main.cpp:15] 带行号的 debug: val = 7
[12:20:55.538] [info] [main.cpp:16] 带行号的 info: hello macro
[12:20:55.538] [error] [main.cpp:17] 带行号的 error
```

在真实工程里，推荐把 `SPDLOG_ACTIVE_LEVEL` 配在 `CMakeLists.txt` 里，做到 Debug 保留调试宏、Release 自动裁剪：

```cmake
target_compile_definitions(main PRIVATE
  $<$<CONFIG:Debug>:SPDLOG_ACTIVE_LEVEL=SPDLOG_LEVEL_DEBUG>
  $<$<NOT:$<CONFIG:Debug>>:SPDLOG_ACTIVE_LEVEL=SPDLOG_LEVEL_INFO>
)
```

### 6.3 异步日志简介（高并发场景按需开启）

默认同步日志的性能已经非常高（普通项目完全够用）。只有在高并发服务器、高频写磁盘怕阻塞业务线程时，才需要引入 `<spdlog/async.h>` 开启异步模式：

```cpp
#include <spdlog/async.h>
#include <spdlog/sinks/basic_file_sink.h>

// 初始化异步线程池：队列容量 8192 条消息，1 个后台写盘线程
spdlog::init_thread_pool(8192, 1);

auto async_file = spdlog::basic_logger_mt<spdlog::async_factory>(
    "async_file", "logs/async.log");
async_file->info("异步写入，不阻塞当前业务线程");
```

_(队列写满时默认采用阻塞策略 `async_overflow_policy::block` 保日志不丢；如果追求业务线程绝对不卡顿，可切换为 `overrun_oldest` 覆盖最旧消息。)_

---

## 七、实战中最容易踩的 4 个坑

### 坑 1：Windows 控制台打印中文乱码

链接外部 `fmt::fmt` 后，编译期 `/utf-8` 已经保证了源码里的中文字符串按 UTF-8 编进程序；但 Windows 控制台默认代码页可能是 GBK（CP936），导致运行时中文变成乱码。

在 `main()` 开头（或 GoogleTest 的 `SetUpTestSuite()`）加一次 UTF-8 代码页设置即可彻底解决：

```cpp
#ifdef _WIN32
#define NOMINMAX             // 防止 <Windows.h> 的 min/max 宏污染 std::min/max
#define WIN32_LEAN_AND_MEAN
#include <Windows.h>
#endif

// 程序启动时调用一次
#ifdef _WIN32
SetConsoleOutputCP(CP_UTF8);
#endif
```

### 坑 2：只调低了 Sink 级别，却忘了调低 Logger 级别

比如想让文件记录 `debug` 日志，写了 `file_sink->set_level(spdlog::level::debug)`，但忘了写 `logger->set_level(spdlog::level::debug)`——结果因为 Logger 默认停在 `info`，所有 `debug` 日志在进入 Sink 之前就被 Logger 自己拦截了。记住：**`logger` 级别必须 ≤ 所有 `sink` 的最低级别**。

### 坑 3：重复创建同名 Logger 直接抛异常崩溃

`spdlog::basic_logger_mt("app", ...)` 会把 `"app"` 注册进全局表，如果代码里不小心第二次调用它，会直接抛出 `spdlog::spdlog_ex`（`logger with name 'app' already exists`）。

- 再次使用已创建的 logger → 用 `spdlog::get("app")`；
- 确实需要重建同名 logger → 先调用 `spdlog::drop("app")` 或 `spdlog::drop_all()`。

### 坑 4：在 GoogleTest 中测试 `spdlog`，上一个用例的 `set_pattern` 泄漏到下一个用例

`spdlog::set_pattern(...)` 不仅修改当前 logger，还会修改全局注册表里的**默认格式化器**！在 [GoogleTest 实用教程](/blog/posts/cpp-googletest-practical-guide/) 的 `TEST_F` 夹具里测试多个 `spdlog` 场景时，除了 `spdlog::drop_all()` 重建默认 logger，还要补一句 **`spdlog::set_pattern("%+")`** 复位默认格式，才能保证每个测试用例完全隔离。
