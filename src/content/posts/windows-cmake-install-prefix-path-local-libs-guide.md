---
author: Dwe1l0nthepast
pubDatetime: 2027-01-01T14:45:00Z
title: "Windows 下 CMake 本地编译安装第三方库（cmake --install + CMAKE_PREFIX_PATH）完全指南：以 fmt 实战并与 vcpkg 共存"
featured: false
draft: false
tags:
  - C++
  - CMake
  - fmt
  - Visual Studio
  - 编译与链接
series:
  name: C++
  group: 工程构建与开源生态
  groupOrder: 2
  order: 2
description: 在 Windows + Visual Studio + CMake 环境下，不依赖包管理器，亲手用 Ninja Multi-Config 编译 Debug/Release 双版本第三方库并通过 cmake --install 安装到固定目录 D:\libs，配合 CMAKE_PREFIX_PATH 实现全电脑多项目 find_package 复用。文章以 fmt-12.2.1 为完整实战案例，深入拆解 find_package 查找规则、与 vcpkg 的共存优先级，以及普通 PowerShell 缺编译器环境与 fmt/ranges.h 等 4 个高频踩坑点。
---

在上一篇 [Windows 下 vcpkg 全局模式 + CMake + Visual Studio 实战指南](/blog/posts/windows-vcpkg-classic-mode-cmake-vs-guide/) 中，我们用 `vcpkg` 解决了多项目共享 GoogleTest 等第三方库的问题。

但在实际开发和学习中，你仍然会经常遇到 **`vcpkg` 覆盖不了或不方便使用的场景**：

- 处于 **离线 / 内网环境**，或者访问 GitHub 下载端口源码很慢；
- 已经从官网或压缩包下好了某份库源码（例如 `fmt-12.2.1`、`googletest-1.18.0`）；
- 想复用的库 **不在 `vcpkg` 仓库里**（冷门开源库、公司内部库、或者你自己封装的公共 C++ 库）；
- 你改过第三方库的源码，需要安装自己定制后的版本。

这时，最硬核、零额外工具依赖、也最能帮你看清 `find_package()` 底层原理的做法，就是 **方案 2：手动用 CMake 编译并通过 `cmake --install` 安装到一个固定前缀目录（如 `D:\libs`），再配一次 `CMAKE_PREFIX_PATH`，让全电脑的 CMake 项目直接 `find_package` 复用。**

> [!IMPORTANT]
> **先掌握方案 2 的核心全景：**
>
> | 问题                                                   | 一句话真相                                                                                                                                              |
> | :----------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
> | **方案 2 的本质是什么？**                              | 自己手动走一遍 `vcpkg` 底层干的事：源码编译（Debug + Release） → `cmake --install --prefix D:\libs` → 生成头文件、`.lib` 和 `*-config.cmake` 配置文件。 |
> | **为什么 Debug 和 Release 可以装进同一个 `D:\libs`？** | 规范的 CMake 库会自动给 Debug 产物加 **`d` 后缀**（如 `fmtd.lib` vs `fmt.lib`），并分别导出 debug/release 两组目标脚本，互不覆盖。                      |
> | **能和 `vcpkg`（方案 1）同时开启吗？**                 | **完全可以！** `vcpkg.cmake` 不会清空你的 `CMAKE_PREFIX_PATH`，而是把自己的目录插在最前面——搜索顺序自动变成 **先找 `vcpkg`，找不到再找 `D:\libs`**。    |

## Table of contents

---

## 一、底层原理：`find_package()` 怎么找到你装的库？

在动手编译之前，先花 1 分钟搞懂 CMake 的 **`find_package()` Config 模式** 约定了什么——看懂它，你以后配任何库（Boost、OpenCV、fmt、GTest）都不会再盲猜路径。

当你在 `CMakeLists.txt` 中写下：

```cmake
find_package(fmt CONFIG REQUIRED)
target_link_libraries(main PRIVATE fmt::fmt)
```

CMake 内部会按官方写死的规则做两步搜索：

1. **确定要搜索的前缀根目录 `<prefix>`**（按优先级从高到低）：
   - 包专属变量：`<Pkg>_DIR`（直接指到含配置文件的文件夹）、`<Pkg>_ROOT`；
   - **`CMAKE_PREFIX_PATH`**（CMake 缓存变量或系统环境变量，支持分号分隔多个路径）；
   - 系统环境变量 `PATH`（去掉末尾 `/bin` 后的上级目录）与系统默认安装路径（Linux 下是 `/usr`、`/usr/local`，Windows 下是 `C:\Program Files` 等）。
2. **在每个 `<prefix>` 下按约定子目录模板往下钻**，寻找 `<Pkg>Config.cmake` 或 `<pkg>-config.cmake`：

```text
<prefix>/
<prefix>/(cmake|CMake)/
<prefix>/<name>*/
<prefix>/(lib|lib64|share)/cmake/<name>*/    ← ⭐ 最标准的安装位置，如 D:/libs/lib/cmake/fmt/
<prefix>/(lib|lib64|share)/<name>*/
```

一旦命中 `D:\libs\lib\cmake\fmt\fmt-config.cmake`，CMake 就会执行这份“说明书”，自动注册好导入目标 **`fmt::fmt`**（附带头文件路径、静态库路径、必需编译选项）。以后只要把新库都 `--prefix D:\libs` 装进这里，CMake 就能自动发现它们。

> [!TIP]
> 以后遇到任何 `find_package` 找不到库的问题，不用瞎猜路径，在配置命令后加上 **`--debug-find-pkg=<包名>`**（例如 `cmake -S . -B build --debug-find-pkg=fmt`），CMake 会把搜过的所有目录和未命中的原因逐条打印出来。

---

## 二、实战：把 `fmt-12.2.1` 编译安装到 `D:\libs`（完整 5 步）

下面以一份已经解压好的本地源码 `C:\Users\17761\Desktop\code\fmt-12.2.1` 为例，从头演示到在 Visual Studio CMake 项目中成功运行。

### 2.1 第 1 步：准备 64 位 MSVC 编译环境

很多人第一步会直接在普通 **Windows PowerShell** 里敲 `cmake -G "Ninja Multi-Config"`，结果直接报错找不到 `cl.exe` 和 `ninja.exe`。

**原因很简单**：

- 普通 Windows PowerShell 默认没有把 Visual Studio 的 `cl.exe`、`ninja.exe` 以及 Windows SDK 的 `INCLUDE` / `LIB` 加进环境变量；
- 之前 `vcpkg install` 能在普通 PowerShell 里跑，是因为 `vcpkg.exe` 内部自己扫描了注册表并在后台调用了 `vcvars64.bat`；
- 手动执行 `cmake` 时，需要我们自己先初始化 64 位 MSVC 环境。

有两种方式任选其一：

- **方式一（推荐）**：在 Windows 开始菜单搜索并打开 **`x64 Native Tools Command Prompt for VS`**；
  > [!WARNING]
  > 一定要选明确带有 **`x64`** 的开发者命令行！普通的 `Developer PowerShell for VS` 默认往往初始化的是 32 位 **x86** 编译器，编出来的库和 VS 的 `x64 Debug` / `x64 Release` 混链会直接报 `LNK1112`（模块计算机类型冲突）。
- **方式二（不换窗口，在普通 PowerShell 一键调用）**：直接用 `cmd /c` 先执行一次 VS 自带的 `vcvars64.bat`，再串行执行后续命令（见下一节末尾的一行版命令）。

### 2.2 第 2 步：配置、编译（Debug + Release）并安装到 `D:\libs`

在 **`x64 Native Tools Command Prompt for VS`** 中依次执行以下 6 条命令：

```bat title="在 x64 Native Tools Command Prompt for VS 中执行"
cd /d C:\Users\17761\Desktop\code\fmt-12.2.1
cmake -S . -B build -G "Ninja Multi-Config" -DFMT_TEST=OFF -DFMT_DOC=OFF
cmake --build build --config Debug
cmake --build build --config Release
cmake --install build --config Debug --prefix D:\libs
cmake --install build --config Release --prefix D:\libs
```

如果你不想切换窗口，也可以直接在 **普通 Windows PowerShell** 中一行跑完（按实际 VS 版本调整 `vcvars64.bat` 路径）：

```powershell title="普通 Windows PowerShell 一行版"
cmd /c '"C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" && cd /d C:\Users\17761\Desktop\code\fmt-12.2.1 && cmake -S . -B build -G "Ninja Multi-Config" -DFMT_TEST=OFF -DFMT_DOC=OFF && cmake --build build --config Debug && cmake --build build --config Release && cmake --install build --config Debug --prefix D:\libs && cmake --install build --config Release --prefix D:\libs'
```

**这三个参数非常关键，建议记住：**

1. **`-G "Ninja Multi-Config"`**：
   - 支持单个 `build` 目录同时构建 `Debug` 和 `Release`（无需建两个构建目录），速度极快（`fmt` 只要 2~3 秒）；
   - 避免独立安装的 `cmake` 与最新 Visual Studio 版本之间的生成器名称不匹配问题（例如 `cmake 4.1` 还不认识 `Visual Studio 18 2026` 生成器，但 `Ninja Multi-Config` 通吃所有 MSVC 版本）。
2. **`-DFMT_TEST=OFF -DFMT_DOC=OFF`**：
   - 查看 `fmt-12.2.1/CMakeLists.txt` 可知，作为顶层项目独立构建时，`FMT_TEST` 和 `FMT_DOC` 默认都是 `ON`；关掉之后只编译核心源文件（`src/format.cc` 和 `src/os.cc`），既省时间又不会去寻找多余的测试或文档依赖。
3. **`--prefix D:\libs`**：
   - 指定安装前缀，同时执行 Debug 与 Release 两次 `cmake --install`，把双版本成品和 CMake 导出文件一起写入 `D:\libs`。

### 2.3 第 3 步：验证 `D:\libs` 的安装产物

安装完成后，去 `D:\libs` 检查目录，可以看到非常标准的 Unix/CMake 布局：

```text
D:\libs\
├── include\
│   └── fmt\
│       ├── base.h / core.h / format.h
│       ├── ranges.h / chrono.h / color.h / std.h ...
└── lib\
    ├── fmtd.lib                        ← Debug 静态库（自动带 d 后缀）
    ├── fmt.lib                         ← Release 静态库
    ├── pkgconfig\fmt.pc
    └── cmake\fmt\
        ├── fmt-config.cmake            ← ⭐ find_package(fmt) 入口
        ├── fmt-config-version.cmake
        ├── fmt-targets.cmake           ← 导出 fmt::fmt 与 fmt::fmt-header-only
        ├── fmt-targets-debug.cmake     ← Debug 映射到 fmtd.lib
        └── fmt-targets-release.cmake   ← Release 映射到 fmt.lib
```

确认齐全后，源码目录下的临时 `build\` 文件夹（甚至整份 `fmt-12.2.1` 源码包）都可以放心删掉，今后所有项目都只依赖 `D:\libs`。

### 2.4 第 4 步：把 `D:\libs` 配置进 `CMAKE_PREFIX_PATH`

有两种配置方式，按习惯二选一（甚至可以同时配）：

- **全局自动生效**：在 **Windows 系统环境变量 → 用户变量** 中新增：
  - 变量名：`CMAKE_PREFIX_PATH`
  - 变量值：`D:/libs`
    （重启 Visual Studio 后，所有新建 CMake 项目无需改动配置即可自动发现 `D:\libs` 里的全部库。）
- **项目级立刻生效（最稳，不等重启）**：在项目的 `CMakePresets.json` 的 `windows-base` → `cacheVariables` 里追加一行：

```json title="CMakePresets.json（可与 vcpkg 工具链共存）"
{
  "name": "windows-base",
  "hidden": true,
  "generator": "Ninja",
  "binaryDir": "${sourceDir}/out/build/${presetName}",
  "installDir": "${sourceDir}/out/install/${presetName}",
  "cacheVariables": {
    "CMAKE_C_COMPILER": "cl.exe",
    "CMAKE_CXX_COMPILER": "cl.exe",
    "CMAKE_TOOLCHAIN_FILE": "D:/vcpkg/scripts/buildsystems/vcpkg.cmake",
    "CMAKE_PREFIX_PATH": "D:/libs"
  },
  "condition": {
    "type": "equals",
    "lhs": "${hostSystemName}",
    "rhs": "Windows"
  }
}
```

保存后，在 Visual Studio 顶部菜单点一次 **`项目(P)` → `删除缓存并重新配置`** 即可生效。

### 2.5 第 5 步：在项目里两行接入并运行验证

在 `CMakeLists.txt` 中加入：

```cmake title="CMakeLists.txt"
find_package(fmt CONFIG REQUIRED)
target_link_libraries(main PRIVATE fmt::fmt)
```

在 `main.cpp` 中测试打印基本类型和 `std::vector`：

```cpp title="main.cpp"
#include <vector>
#include <fmt/core.h>
#include <fmt/ranges.h>

int main() {
    std::vector<int> v{1, 1, 2, 3, 5, 8, 13, 21};
    fmt::print("Fibonacci: {}\n", v);
    return 0;
}
```

编译运行，终端直接输出：

```text
Fibonacci: [1, 1, 2, 3, 5, 8, 13, 21]
```

> [!NOTE]
> 观察实际编译命令行可以看到，链接 `fmt::fmt` 后，CMake 自动为 `main.cpp` 加上了 `-external:ID:\libs\include` 和 `/utf-8`（因为 `fmt` 默认开启了 `FMT_UNICODE=ON`），源代码保持 UTF-8 编码即可无警告编译并正常输出中文。

---

## 三、进阶：方案 2（`D:\libs`）与方案 1（`vcpkg`）如何共存？

很多人会担心：同时配了 `CMAKE_TOOLCHAIN_FILE`（`vcpkg`）和 `CMAKE_PREFIX_PATH`（`D:\libs`），两边会不会打架？

**结论：完全不会打架，而且是绝配。**

直接翻看 `D:\vcpkg\scripts\buildsystems\vcpkg.cmake` 的源码逻辑就能看明白：它 **不会清空** 你原本设置的 `CMAKE_PREFIX_PATH`，而是把 `vcpkg` 的安装路径（`D:/vcpkg/installed/x64-windows`）**插在 `CMAKE_PREFIX_PATH` 的最前面**。

因此同时开启时，查找优先级非常清晰：

```text
find_package(XXX CONFIG REQUIRED)
  ├─ 1. 先查 vcpkg（D:/vcpkg/installed/x64-windows）   ← 如 GTest
  └─ 2. 没找到，再查 D:/libs                          ← 如本地手动安装的 fmt 或自研库
```

### 共存时记住两条避坑铁律

1. **尽量别把同一个库在两边各装一个不同版本**：
   如果 `vcpkg` 和 `D:\libs` 里都有 `fmt`，默认永远优先命中 `vcpkg` 那一版；若确实需要强制某项目使用 `D:\libs` 中的版本，单独给它传缓存变量 `-Dfmt_DIR="D:/libs/lib/cmake/fmt"` 即可覆盖优先级。
2. **保持架构与 C++ 运行时库（CRT）一致**：
   `vcpkg` 的 `x64-windows` 默认使用 **64 位 + 动态运行时库（`/MD` / `/MDd`）**；用方案 2 手动编译安装进 `D:\libs` 的库也必须同样使用 **x64 + `/MD` / `/MDd`**（例如编译 GoogleTest 时要加 `-Dgtest_force_shared_crt=ON`），否则混链会报 `LNK2038: mismatch detected for 'RuntimeLibrary'`。

---

## 四、实战中常见的 4 个坑与避坑清单

### 坑 1：用 `fmt::print("{}", v)` 打印 `std::vector` 直接编译报错

只写 `#include <fmt/core.h>` 时，编译会报：

```text
error C2079: “_”使用未定义的 struct“fmt::v12::detail::type_is_unformattable_for<std::vector<int>, char>”
```

`fmt` 为了加快编译速度，把各类格式化器拆成了按需头文件，常用速查如下：

| 头文件                          | 适用类型 / 功能                                                             |
| :------------------------------ | :-------------------------------------------------------------------------- |
| `<fmt/core.h>` / `<fmt/base.h>` | 基础类型（整数、浮点、字符串、指针等）                                      |
| **`<fmt/ranges.h>`**            | **STL 容器**（`vector`、`map`、`set`、`array`）、`pair`、`tuple`            |
| `<fmt/chrono.h>`                | `std::chrono` 时间点与时长                                                  |
| `<fmt/std.h>`                   | `std::optional`、`std::variant`、`std::filesystem::path`、`std::thread::id` |
| `<fmt/color.h>`                 | 终端彩色字体与样式输出                                                      |

补上 `#include <fmt/ranges.h>` 即可解决。

### 坑 2：误用 32 位终端编译导致链接时报 `LNK1112`

如果用默认 32 位的开发者终端编出 32 位 `fmtd.lib`，再在 VS 的 `x64 Debug` 项目里链接，链接器会直接报错架构不匹配。始终使用 **`x64 Native Tools Command Prompt for VS`** 或 **`vcvars64.bat`** 即可彻底杜绝。

### 坑 3：把库编成动态库（DLL）后运行报“找不到 xxx.dll”

`fmt`、`googletest` 默认用 `cmake --install` 编出来的是 **静态库（`.lib`）**，链接后直接打进 `.exe`，运行无任何额外依赖。如果你手动加了 `-DBUILD_SHARED_LIBS=ON` 编译动态库，`.dll` 会被装进 `D:\libs\bin\`——此时需要把 `D:\libs\bin` 加入系统 `PATH`（这也是 `vcpkg` 的优势之一：`vcpkg.cmake` 会自动把依赖 `.dll` 复制到 `.exe` 同级目录）。

### 坑 4：全部混装进 `D:\libs` 之后不好单独卸载旧版本

把十几个库都 `--prefix D:\libs` 混装在一个目录里时，虽然 `CMAKE_PREFIX_PATH` 只需配一个路径，但以后想删掉某个库的旧版本会比较麻烦。如果你注重可卸载性，可以 **按库分目录安装**：

```powershell
cmake --install build --config Debug   --prefix D:\libs\fmt-12.2.1
cmake --install build --config Release --prefix D:\libs\fmt-12.2.1
```

然后把 `CMAKE_PREFIX_PATH` 用分号拼起来（`D:/libs/fmt-12.2.1;D:/libs/spdlog-1.15.0`），卸载时直接删对应文件夹即可。

---

## 五、通用公式：把这套方法套用到任意其他 CMake 库

以后拿到任何自带 `CMakeLists.txt` 的 C/C++ 开源库（或者你自己写的工具库），都可以直接套用同一套 4 行公式安装到 `D:\libs`：

```bat
cmake -S . -B build -G "Ninja Multi-Config" <按需关闭测试/示例的选项>
cmake --build build --config Debug
cmake --build build --config Release
cmake --install build --config Debug --prefix D:\libs
cmake --install build --config Release --prefix D:\libs
```

几个常见库推荐附带的精简开关：

- **fmt**：`-DFMT_TEST=OFF -DFMT_DOC=OFF`
- **GoogleTest**：`-Dgtest_force_shared_crt=ON -DCMAKE_CXX_STANDARD=17`
- **spdlog**：`-DSPDLOG_BUILD_EXAMPLE=OFF -DSPDLOG_BUILD_TESTS=OFF`
- **nlohmann/json**：`-DJSON_BuildTests=OFF`

把 **方案 1（`vcpkg` 管主流开源库）** 和 **方案 2（`cmake --install` 管离线/定制/自研库）** 搭配起来，基本就打通了 Windows 下现代 CMake 依赖管理的完整工作流。
