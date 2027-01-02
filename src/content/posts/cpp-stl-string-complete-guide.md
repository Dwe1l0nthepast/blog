---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T13:23:00Z
title: "C++ STL std::string 速查与实战手册：全量成员函数、查找与切片、SSO 内存模型与避坑指南"
featured: false
draft: false
tags:
  - C++
  - STL
  - 字符串
  - 现代 C++
  - 内存管理
series:
  name: C++
  group: STL 字符串
  groupOrder: 8
  order: 1
description: 对照 cplusplus.com 官方参考文档与现代 C++（C++11–23）工程实践编写的 std::string 完整中文函数手册：开篇提供全量成员与非成员函数一图速查表，逐类详解构造与 ""s 字面量、元素访问与 C 串互操作（c_str/data/copy）、容量管理、两套修改器重载（下标版 vs 迭代器版）、六大查找函数与 npos、trim/split/replace_all 实战模板、getline 与数值转换，以及 SSO 优化与迭代器失效规则。
---

```cpp
#include <string>

// std::string 是类模板 std::basic_string<char> 的类型别名
using string = std::basic_string<
    char,
    std::char_traits<char>,
    std::allocator<char>
>;
```

- **底层结构**：连续字节缓冲区 + **SSO**（Small String Optimization，短字符串优化）——短串直接内嵌于栈对象内部零堆分配，长串退化为堆上动态数组；C++11 起标准保证连续存储且末尾始终维护 `'\0'`。
- **核心复杂度**：随机访问 $O(1)$ · 尾部追加/弹出摊还 $O(1)$ · 中间插删/替换 $O(n)$ · 子串查找最坏 $O(n \cdot m)$。
- **迭代器类别**：随机访问迭代器（C++20 起为连续迭代器），**按字节（`char`）而非 Unicode 字符计数**（UTF-8 中文 1 字占 3 字节）。
- **一句话选型**：需要**拥有、拼接或原地修改**字符串时的默认选择；函数只读传参或零拷贝切片请优先用 C++17 `std::string_view`。

## Table of contents

---

## 一、全量函数一图速查表

> 对照 [cplusplus.com — `std::string`](https://cplusplus.com/reference/string/string/)，汇总全部常用成员函数、成员常量与非成员重载（含 C++14–23 核心扩展），方便随时回查。

| 分类         | 函数 / 语法                                      | 返回值                        | 复杂度              | 一句话说明                                                              |
| :----------- | :----------------------------------------------- | :---------------------------- | :------------------ | :---------------------------------------------------------------------- |
| **构造赋值** | `string(...)`                                    | —                             | $O(1)$ / $O(n)$     | 默认 / 拷贝 / 子串 / C 串 / 前 `n` 字节 / 填充 `n` 个字符 / 区间 / 移动 |
|              | `operator=` / `assign(...)`                      | `string&`                     | $O(n)$ / $O(1)$     | 覆写内容（支持 C 串、子串、重复字符、初始化列表等）                     |
|              | `"abc"s`（`std::string_literals`）               | `std::string`                 | $O(n)$              | **C++14** 字符串字面量后缀，保留内嵌 `'\0'`                             |
| **元素访问** | `s[i]`                                           | `char&` / `const char&`       | $O(1)$              | 不检查越界；`s[s.size()]` 合法返回 `'\0'`（禁改成非 `'\0'`）            |
|              | `s.at(i)`                                        | `char&` / `const char&`       | $O(1)$              | 带越界检查，越界抛 `std::out_of_range`                                  |
|              | `s.front()` / `s.back()`                         | `char&` / `const char&`       | $O(1)$              | 首 / 尾字符引用（C++11，**空串调用是 UB**）                             |
|              | `s.c_str()` / `s.data()`                         | `const char*` / C++17 `char*` | $O(1)$              | 获取以 `'\0'` 结尾的底层连续字符指针（C++17 非 const `data()` 可写）    |
| **迭代器**   | `begin`/`end`、`cbegin`/`cend`                   | 随机访问迭代器                | $O(1)$              | 正向遍历 `[begin, end)`                                                 |
|              | `rbegin`/`rend`、`crbegin`/`crend`               | 反向迭代器                    | $O(1)$              | 逆向遍历（`++rit` 朝首字符走）                                          |
| **容量管理** | `size()` / `length()`                            | `size_type`                   | $O(1)$              | **完全等价**，均返回当前字节数（不含末尾 `'\0'`）                       |
|              | `empty()` / `max_size()`                         | `bool` / `size_type`          | $O(1)$              | 判空 / 理论最大长度                                                     |
|              | `capacity()`                                     | `size_type`                   | $O(1)$              | 不触发扩容前可容纳的最大字节数                                          |
|              | `reserve(n)`                                     | `void`                        | 最多 $O(n)$         | **只增 `capacity` 不改 `size`**（C++20 起不再缩容）                     |
|              | `resize(n)` / `resize(n, ch)`                    | `void`                        | 最多 $O(n)$         | **改变 `size`**：变大补 `'\0'` 或 `ch`，变小截断尾部                    |
|              | `resize_and_overwrite(n, op)`                    | `void`                        | $O(n)$              | **C++23** 跳过默认填零，直接让回调向缓冲区写入后定长                    |
|              | `clear()` / `shrink_to_fit()`                    | `void`                        | $O(1)$ / $O(n)$     | 长度归 0（保留容量）/ 请求释放多余容量（C++11，非强制）                 |
| **修改器**   | `s += ...` / `append(...)`                       | `string&`                     | 摊还 $O(k)$         | 尾部原地追加字符、C 串、`string` 或子串（循环拼接首选）                 |
|              | `push_back(ch)` / `pop_back()`                   | `void`                        | 摊还 $O(1)$         | 尾插 / 尾删单个字符（`pop_back` C++11 起，**空串 UB**）                 |
|              | `insert(pos, ...)` / `insert(it, ...)`           | `string&` / `iterator`        | $O(n)$              | 按下标或迭代器在指定位置前插入                                          |
|              | `erase(pos, len)` / `erase(it)` / `erase(f, l)`  | `string&` / `iterator`        | $O(n)$              | **下标版删 `[pos, pos+len)`；迭代器版删单字符或 `[f, l)`**              |
|              | `replace(pos, len, ...)` / `replace(f, l, ...)`  | `string&`                     | $O(n)$              | 将指定区间替换为新字符串/子串/重复字符                                  |
|              | `swap(other)`                                    | `void`                        | $O(1)$              | 交换两字符串内容（注意 SSO 下可能令元素指针失效）                       |
|              | `copy(buf, len, pos = 0)`                        | `size_type`（复制字节数）     | $O(\text{len})$     | 拷贝子串到裸数组（**⚠️ 不自动补 `'\0'`！**）                            |
| **查找匹配** | `std::string::npos`                              | `static constexpr size_t`     | —                   | 查找失败哨兵值（值为 `size_t(-1)`）                                     |
|              | `find(target, pos = 0)`                          | `size_type` 或 `npos`         | 最坏 $O(n \cdot m)$ | 从 `pos` 向后找**完整子串或单字符**首次出现位置                         |
|              | `rfind(target, pos = npos)`                      | `size_type` 或 `npos`         | 最坏 $O(n \cdot m)$ | 从 `pos` 向前找**完整子串或单字符**最后出现位置                         |
|              | **`find_first_of(chars, pos = 0)`**              | `size_type` 或 `npos`         | $O(n \cdot k)$      | 找**字符集 `chars` 中任意一个字符**首次出现位置                         |
|              | **`find_last_of(chars, pos = npos)`**            | `size_type` 或 `npos`         | $O(n \cdot k)$      | 逆向找**字符集 `chars` 中任意一个字符**最后出现位置                     |
|              | `find_first_not_of(chars, pos = 0)`              | `size_type` 或 `npos`         | $O(n \cdot k)$      | 找首个**不在 `chars` 中**的字符（去首空白 `ltrim` 核心）                |
|              | `find_last_not_of(chars, pos = npos)`            | `size_type` 或 `npos`         | $O(n \cdot k)$      | 找末个**不在 `chars` 中**的字符（去尾空白 `rtrim` 核心）                |
|              | `starts_with(x)` / `ends_with(x)`                | **`bool`**                    | $O(m)$              | **C++20** 前缀 / 后缀精确匹配                                           |
|              | `contains(x)`                                    | **`bool`**                    | 最坏 $O(n \cdot m)$ | **C++23** 判断是否包含子串或字符                                        |
| **切片比较** | `substr(pos = 0, len = npos)`                    | **`std::string`**（新拷贝）   | $O(\text{len})$     | 截出新子串；`pos > size()` 抛 `out_of_range`                            |
|              | `compare(...)`                                   | `int`（`<0` / `0` / `>0`）    | $O(n)$              | 字典序比较，支持直接指定 `(pos, len)` 零分配局部比较                    |
| **配置器**   | `get_allocator()`                                | `allocator_type`              | $O(1)$              | 返回配置器副本                                                          |
| **非成员**   | `a + b`、`==` `!=` `<` `<=` `>` `>=` / `<=>`     | `string` / `bool`             | $O(n)$              | 拼接生成新串 / 字典序比较                                               |
|              | `operator>>` / `operator<<` / **`std::getline`** | `istream&` / `ostream&`       | $O(n)$              | 空白分词读入 / 输出 / **按行或指定分隔符完整读入**                      |
|              | `std::stoi`/`stoll`/`stod`、`std::to_string`     | 数值 / `std::string`          | $O(n)$              | 字符串 ↔ 数值互转（同在 `<string>` 头文件）                             |
|              | `std::erase(s, ch)` / `std::erase_if(s, pred)`   | `size_type`（删除数）         | $O(n)$              | **C++20** 一行按字符或条件批量删除                                      |

---

## 二、构造、赋值与 `""s` 字面量详解

### 2.1 常用构造重载与 `()` vs `{}` 陷阱

| 重载形式                  | 写法示例                                                | 结果与要点                                                 |
| :------------------------ | :------------------------------------------------------ | :--------------------------------------------------------- |
| 1. 默认构造               | `std::string s;`                                        | 空串 `""`，零堆分配                                        |
| 2. C 风格字符串构造       | `std::string s("hello");`                               | 遇到首个 `'\0'` 停止；**绝不能传 `nullptr`（UB！）**       |
| 3. 缓冲区前 `n` 字节构造  | `std::string s("a\0b", 3);`                             | **保留内嵌 `'\0'`**，长度精确为 3，适合二进制协议帧        |
| 4. 子串构造（substring）  | `std::string s(src, pos, len);`                         | 从 `src[pos]` 起拷贝至多 `len` 字节（省略 `len` 直到末尾） |
| 5. 填充构造（fill）       | `std::string s(5, '*');`                                | `"*****"`；**注意 `std::string{5, '*'}` 会变成 2 字节！**  |
| 6. 区间 / 列表 / 拷贝移动 | `std::string s(v.begin(), v.end());`                    | 支持任意输入迭代器区间、拷贝与 $O(1)$ 移动                 |
| 7. C++14 `""s` 字面量     | `using namespace std::string_literals; auto s = "hi"s;` | 直接构造 `std::string`（可安全保留 `"a\0b"s` 内嵌空字节）  |

> [!WARNING]
> **切忌把 `const char* p = nullptr;` 传给 `std::string(p)`！** 标准规定传空指针是**未定义行为（UB）**，通常会直接段错误崩溃（C++23 起显式删除了 `std::string(nullptr)` 重载，可在编译期拦住字面量 `nullptr`，但运行期空指针仍需自己判空）。

```cpp title="std::string 全部常用构造、""s 字面量与 assign 速查"
#include <iostream>
#include <string>
#include <vector>

using namespace std::string_literals;

int main() {
    std::string s1;                       // ""
    std::string s2("hello world");        // C 串构造
    std::string s3(s2, 6, 5);             // 子串构造: "world"
    std::string s4(5, '-');               // 填充构造: "-----"（必须用圆括号！）
    std::string s5("ab\0cd", 5);          // 指定长度，保留内嵌 '\0'
    auto s6 = "xy\0z"s;                   // C++14 字面量，size == 4

    std::vector<char> chars{'C', '+', '+'};
    std::string s7(chars.begin(), chars.end());

    // assign 覆写（尽量复用已有容量）
    s1.assign(3, '!');                    // "!!!"
    s1.assign(s2, 0, 5);                  // "hello"

    std::cout << "s1=" << s1 << ", s3=" << s3 << ", s4=" << s4
              << ", s5.size=" << s5.size() << ", s6.size=" << s6.size()
              << ", s7=" << s7 << '\n';
    return 0;
}
```

---

## 三、元素访问、C 串互操作与容量管理

### 3.1 `c_str()` vs `data()` 与 C API 缓冲区写入

- **C++11 起**：`s.c_str()` 与 `s.data()` 均保证返回以 `'\0'` 结尾的连续字符数组首地址；
- **C++17 起**：非 `const` 字符串调用 `s.data()` 返回**可写指针 `char*`**！因此对接需要写缓冲区的 C API（如 `read()` / `recv()` / `snprintf()`）时，可直接 `s.resize(n);` 后把 `s.data()` 传给 C 函数，无需再先开 `std::vector<char>` 再拷贝一次；
- **`s.copy(buf, len, pos)` 陷阱**：`copy()` **不会**在目标裸数组 `buf` 末尾自动写入 `'\0'`，必须手动补 `buf[copied] = '\0';`。

### 3.2 `size()`、`length()` 与 UTF-8 字节陷阱

- `s.size()` 与 `s.length()` **底层完全相同**，只是历史命名兼容（`size()` 对齐 STL 容器，`length()` 对齐文本习惯）；
- **UTF-8 关键认知**：`std::string` 是**编码无关的字节容器**。UTF-8 编码下每个中文汉字占 3 字节，`"你好"` 的 `size()` 为 **6** 而非 2；直接按任意字节下标做 `substr()` 可能截断半个 UTF-8 字符产生乱码！

### 3.3 `reserve()` vs `resize()` vs `shrink_to_fit()`

- **`reserve(n)`**：**只扩 `capacity()`，不改 `size()`**，消除循环拼接过程中的多次堆扩容（C++20 起 `reserve()` 绝不会缩小已有容量）；
- **`resize(n)` / `resize(n, ch)`**：**直接改变 `size()`**，变大填 `'\0'` 或 `ch`，变小截断尾部；
- **`shrink_to_fit()`**：请求释放多余堆容量（非强制，实现可忽略）。

```cpp title="元素访问、C++17 可写 data() 与容量管理速查"
#include <cstdio>
#include <iostream>
#include <stdexcept>
#include <string>

int main() {
    std::string s = "C++20";
    s.front() = 'c';                      // "c++20"
    std::cout << "back=" << s.back() << ", null_term=" << (s[s.size()] == '\0') << '\n';

    try {
        (void)s.at(99);
    } catch (const std::out_of_range& e) {
        std::cout << "at() caught: " << e.what() << '\n';
    }

    // C++17 非 const data() 直接配合 C 风格写入 API
    std::string buf(32, '\0');
    int written = std::snprintf(buf.data(), buf.size(), "id=%d", 42);
    if (written > 0) buf.resize(static_cast<std::size_t>(written));

    // reserve 预留 + shrink_to_fit
    std::string grow;
    grow.reserve(128);
    grow += "fast";
    std::cout << "buf=" << buf << ", size=" << grow.size()
              << ", cap=" << grow.capacity() << '\n';
    return 0;
}
```

---

## 四、修改器全解：分清「下标版」与「迭代器版」重载

`std::string` 的 `insert`、`erase`、`replace` 既兼容传统下标风格又兼容 STL 迭代器风格，**返回值和参数个数截然不同**，最容易记混：

| 操作            | 下标版重载（返回 **`string&`**，支持链式调用）                   | 迭代器版重载（兼容 STL 算法风格）                                    |
| :-------------- | :--------------------------------------------------------------- | :------------------------------------------------------------------- |
| **插入**        | `s.insert(pos, "abc")` / `s.insert(pos, n, ch)`                  | `s.insert(it, ch)` / `s.insert(it, f, l)`（返 `iterator`）           |
| **删除**        | **`s.erase(pos, len = npos)`**（删从 `pos` 起至多 `len` 字符！） | **`s.erase(it)`**（仅删 1 字符！）/ `s.erase(f, l)`（返 `iterator`） |
| **替换**        | `s.replace(pos, len, "new")`                                     | `s.replace(first, last, "new")`（返 `string&`）                      |
| **按值/条件删** | —                                                                | **C++20**：`std::erase(s, ch)` / `std::erase_if(s, pred)`            |

> [!WARNING]
> **两大极易踩中的坑**：
>
> 1. **`s.erase(3)` 不是只删下标 3！** 下标版第 2 参数默认是 `npos`，`s.erase(3)` 会**删掉从下标 3 直到末尾的全部字符**！只删下标 `i` 的单个字符要写 **`s.erase(i, 1)`** 或 `s.erase(s.begin() + i)`；
> 2. **循环拼接务必用 `s += x` 或 `s.append(x)`，严禁写 `s = s + x`！** 后者每轮构造新串全量拷贝，循环 $n$ 次直接退化为 **$O(n^2)$**；前者摊还总复杂度为 **$O(n)$**。

```cpp title="修改器两套重载、replace 与 C++20 std::erase/erase_if"
#include <cctype>
#include <iostream>
#include <string>

int main() {
    std::string s = "hello world";

    s += "!";                                // 原地 O(1) 摊还追加
    s.append(2, '?');                        // "hello world!??"
    s.pop_back();                            // "hello world!?"

    s.insert(5, " modern");                  // 下标版: "hello modern world!?"
    s.replace(6, 6, "C++");                  // 把 "modern" 替换为 "C++": "hello C++ world!?"

    s.erase(s.size() - 2, 2);                // 下标版删最后 2 个字符: "hello C++ world"
    s.erase(s.begin());                      // 迭代器版只删首字符: "ello C++ world"

    // C++20 一行按字符 / 谓词批量删除
    std::erase(s, ' ');                      // "elloC++world"
    std::erase_if(s, [](unsigned char c) { return c == '+'; });

    std::cout << "final: " << s << '\n';     // "elloCworld"
    return 0;
}
```

---

## 五、查找全家桶（`find*` / `npos` / `substr` / `compare`）与高频工具模板

### 5.1 必须分清：`find`（完整子串）vs `find_first_of`（任意单字符集合）

这是 `std::string` 查找函数里**踩坑率第一名**：

- **`s.find("abc")`**：寻找连续完整的子串 **`"abc"`**；
- **`s.find_first_of("abc")`**：把 `"abc"` 当成**字符集合 `{'a', 'b', 'c'}`**，只要遇到其中**任意一个字符**立刻返回下标！
- **`s.find_first_not_of(" \t\r\n")` / `s.find_last_not_of(" \t\r\n")`**：寻找首/末个非空白字符——实现 `trim()` 的黄金组合。

### 5.2 `npos` 判空铁律与 `substr` / `compare` 细节

- **永远用 `std::size_t`（或 `auto`）接返回值并与 `std::string::npos` 比较**：不要强转 `int`（64 位下 `npos` 是 `18446744073709551615`，转 `int` 虽为 `-1`，但若字符串长度超 2GB 会误判）；
- **`s.substr(pos, len)`**：
  - `pos == s.size()` 合法，返回空串 `""`；**`pos > s.size()` 抛出 `std::out_of_range`**；
  - `pos + len > s.size()` **不会越界**，会自动截断到末尾；
  - `std::string::substr()` 会分配并拷贝新串（$O(\text{len})$）；只读切片时先转 `std::string_view(s).substr(pos, len)` 仅 **$O(1)$ 零拷贝**！
- **`s.compare(pos, len, other)`**：直接比较 `s` 的局部片段与 `other`，省去先 `substr()` 构造临时串的开销；返回 `< 0`（小于）、`0`（相等）、`> 0`（大于）。
- **C++20 / C++23 语义化判断**：C++20 新增 **`s.starts_with(prefix)`** 与 **`s.ends_with(suffix)`**；C++23 新增 **`s.contains(sub)`**。

### 5.3 日常必背三大字符串工具：`trim`、`split`、`replace_all`

```cpp title="std::string 查找全家桶、trim / split / replace_all 与 C++20 前后缀检查"
#include <iostream>
#include <string>
#include <string_view>
#include <vector>

// 1. 去除首尾空白（find_first_not_of + find_last_not_of）
std::string trim(std::string_view sv) {
    constexpr std::string_view ws = " \t\r\n";
    std::size_t l = sv.find_first_not_of(ws);
    if (l == std::string_view::npos) return {};
    std::size_t r = sv.find_last_not_of(ws);
    return std::string(sv.substr(l, r - l + 1));
}

// 2. 按分隔符切分（支持多字符分隔符）
std::vector<std::string> split(std::string_view sv, std::string_view delim) {
    std::vector<std::string> out;
    std::size_t start = 0;
    while (true) {
        std::size_t pos = sv.find(delim, start);
        if (pos == std::string_view::npos) {
            out.emplace_back(sv.substr(start));
            break;
        }
        out.emplace_back(sv.substr(start, pos - start));
        start = pos + delim.size();
    }
    return out;
}

// 3. 全局子串替换（注意 pos += to.size() 防死循环！）
void replace_all(std::string& s, std::string_view from, std::string_view to) {
    if (from.empty()) return;
    std::size_t pos = 0;
    while ((pos = s.find(from, pos)) != std::string::npos) {
        s.replace(pos, from.size(), to);
        pos += to.size();  // 关键：跳过刚替换进去的内容，避免 to 包含 from 时死循环
    }
}

int main() {
    std::string raw = "  https://example.com/a,b,c  ";
    std::string clean = trim(raw);

    // C++20 starts_with / ends_with 与局部 compare
    std::cout << "https? " << clean.starts_with("https://")
              << ", host_eq? " << (clean.compare(8, 11, "example.com") == 0) << '\n';

    // find vs find_first_of 对比
    std::string path = "/usr/local/bin/g++";
    std::size_t last_slash = path.rfind('/');
    std::cout << "filename=" << path.substr(last_slash + 1)
              << ", first_vowel_idx=" << path.find_first_of("aeiou") << '\n';

    // split 与 replace_all
    auto parts = split("foo::bar::baz", "::");
    std::string text = "a -> aa -> a";
    replace_all(text, "a", "ab");
    std::cout << "parts=" << parts.size() << ", replaced=" << text << '\n';
    return 0;
}
```

---

## 六、流输入（`getline` 陷阱）与数值转换

### 6.1 `operator>>` 后紧跟 `std::getline()` 读到空行怎么办？

- `is >> num;` 读走数字后会把行尾的 **`'\n'`** 留在输入缓冲区；
- 紧接着调用 `std::getline(is, line);` 立刻撞上残留的 `'\n'`，**读出一个空字符串直接返回**！
- **最简洁标准解法**：在 `getline` 前加 **`std::ws`**（吃掉前导空白含换行）——`std::getline(is >> std::ws, line)`，或在精确只想丢弃本行剩余字符时用 `is.ignore(std::numeric_limits<std::streamsize>::max(), '\n')`。

### 6.2 `<string>` 自带数值转换速查

| 函数                                         | 说明与注意                                                                                                       |
| :------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `std::stoi(s, &idx, base)`                   | 字符串转 `int`（还有 `stol` / `stoll` / `stoul` / `stoull`）；可指定进制 `base`（2–36，0 表示自动识别 `0x`/`0`） |
| `std::stof(s, &idx)` / `std::stod` / `stold` | 字符串转 `float` / `double` / `long double`                                                                      |
| `std::to_string(val)`                        | 数值转 `std::string`（浮点默认固定 6 位小数，不可控精度；需格式控制用 `{fmt}` 或 C++20 `std::format`）           |

> [!TIP]
> **`stoi`/`stod` 的异常与尾随垃圾陷阱**：
>
> 1. 无法解析时抛 `std::invalid_argument`，溢出抛 `std::out_of_range`；
> 2. **`std::stoi("123abc")` 不会报错！** 它会返回 `123` 并把 `idx` 置为 `3`。要求整串合法必须检查 **`idx == s.size()`**；
> 3. 高频解析且不希望抛异常、不受本地化 locale 影响时，优先用 C++17 `<charconv>` 的 `std::from_chars` / `std::to_chars`。

```cpp title="std::getline 配合 std::ws、自定义分隔符与 stoi/to_string 严格校验"
#include <iostream>
#include <sstream>
#include <string>

int main() {
    // 1. >> 之后配合 std::ws 安全 getline
    std::istringstream iss("42\nHello Modern C++\nkey=value\n");
    int age = 0;
    std::string line, key, val;
    iss >> age;
    std::getline(iss >> std::ws, line);  // 跳过残留 '\n'，完整读到 "Hello Modern C++"
    std::getline(iss, key, '=');         // 自定义分隔符 '='
    std::getline(iss, val);

    // 2. stoi 严格整串校验 + 十六进制解析
    std::size_t idx = 0;
    int hex_val = std::stoi("ff", &idx, 16);
    bool full_match = (idx == 2);

    std::cout << "age=" << age << ", line=[" << line << "], kv=" << key << ":" << val
              << ", hex=" << hex_val << " (full=" << full_match << ")"
              << ", to_string=" << std::to_string(hex_val) << '\n';
    return 0;
}
```

---

## 七、SSO 短字符串优化与迭代器失效速查

### 7.1 三大主流标准库 SSO 布局对比（64 位）

C++11 起标准**禁止了写时复制（COW）**，现代三大实现全部采用 **SSO（Small String Optimization）**：当字符串长度不超过栈内缓冲区上限时，**零 `new`/`delete` 堆分配**！

| 标准库实现        | `sizeof(std::string)` | SSO 免堆分配上限 | 内部特点                                |
| :---------------- | :-------------------- | :--------------- | :-------------------------------------- |
| **MSVC STL**      | 32 字节               | **15 字节**      | 16 字节联合体缓冲 + `size` + `capacity` |
| **GCC libstdc++** | 32 字节               | **15 字节**      | 自指向指针 + `size` + 16 字节联合体缓冲 |
| **Clang libc++**  | **24 字节**           | **22 字节**      | 压缩标志位技巧，空间最省、SSO 上限最高  |

### 7.2 迭代器、指针与引用失效速查表

| 操作                                  | 失效规则                                                                                                                   |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| 任意可能修改长度且触发扩容的操作      | **全部迭代器、指针、引用立即失效**                                                                                         |
| `insert` / `erase` / `replace` 未扩容 | 被修改位置及之后的迭代器失效；`c_str()`/`data()` 指针仍可能被标准视为失效                                                  |
| `pop_back()` / `clear()`              | `pop_back` 使被删尾元素和 `end()` 失效；`clear` 使所有元素失效                                                             |
| **`s1.swap(s2)`（或移动赋值）**       | **⚠️ SSO 特有冷坑**：与 `std::vector` 不同，短串存在对象栈内，**`swap` 后指向元素的指针/引用会指向交换后的新内容或失效！** |

---

## 八、高频避坑与现代 C++（C++14–23）速览

| 坑点 / 演进                        | 说明与正确做法                                                                                                                                         |
| :--------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`s.erase(pos)` 以为只删 1 字符** | 实际删从 `pos` 到末尾全部！删单字符写 `s.erase(pos, 1)` 或 `s.erase(s.begin() + pos)`                                                                  |
| **循环中写 `s = s + c`**           | $O(n^2)$ 性能雪崩；改用 `s += c` / `s.push_back(c)` + 预先 `s.reserve(N)`                                                                              |
| **`find` 与 `find_first_of` 混用** | 找整串用 `find`，找字符集合里任意一个字符用 `find_first_of`                                                                                            |
| **UTF-8 中文直接按字节 `substr`**  | `size()` 是字节数不是字数，盲目按字节切可能劈碎多字节字符导致乱码                                                                                      |
| **只读函数参数写 `const string&`** | 传字面量 `"abc"` 会构造临时 `std::string`；C++17 起优先改用 **`std::string_view`**                                                                     |
| **C++14 / 17 / 20 / 23 演进**      | C++14 `"abc"s`；C++17 非 const `data()` + `std::string_view`；C++20 `starts_with`/`ends_with`/`std::erase_if`；C++23 `contains`/`resize_and_overwrite` |

---

## 参考资料

1. [cplusplus.com — `std::string` 官方参考文档](https://cplusplus.com/reference/string/string/)
2. [cplusplus.com — `std::string::find` 参考](https://cplusplus.com/reference/string/string/find/)
3. [cplusplus.com — `std::string::find_first_of` 参考](https://cplusplus.com/reference/string/string/find_first_of/)
4. [cplusplus.com — `std::string::substr` 参考](https://cplusplus.com/reference/string/string/substr/)
5. [cplusplus.com — `std::getline` 参考](https://cplusplus.com/reference/string/string/getline/)
6. [cplusplus.com — `std::stoi` 与 `std::to_string` 参考](https://cplusplus.com/reference/string/stoi/)
7. 本专栏关联篇：[std::vector 速查手册](/blog/posts/cpp-stl-vector-complete-guide/)、[现代 C++ 格式化库 `{fmt}` 完全教学指南](/blog/posts/cpp-fmt-library-complete-guide/)
