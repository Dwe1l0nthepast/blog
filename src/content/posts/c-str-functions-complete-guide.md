---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T13:47:00Z
title: "C/C++ 字符串函数 str* 全家桶速查手册：17 个 <string.h> 核心函数、经典陷阱与安全替代"
featured: false
draft: false
tags:
  - C语言
  - C++
  - 字符串
  - 系统级编程
  - 标准库
series:
  name: C 语言
  order: 4
description: 对照 cplusplus.com <cstring> 官方参考文档编写的 17 个标准 str* 函数完整速查与实战手册：按拷贝、拼接、比较、搜索切分与长度/错误五大类提供一图速查表，逐类讲透 strncpy 不补 '\0'、strncat 长度语义、Schlemiel O(n^2) 拼接、strspn/strcspn/strpbrk 辨析、strtok 破坏原串与非线程安全、strlen 无符号下溢等经典大坑，并给出 snprintf/strtok_r/C23 strdup 与现代 C++ 替代方案。
---

```c
#include <string.h>  // C 语言标准头文件（全局命名空间）
#include <cstring>   // C++ 标准头文件（std:: 命名空间）
```

- **核心定位**：专用于处理 **以 `'\0'` 结尾的 C 风格字符串**（Null-terminated Byte String）的 17 个 ISO C 标准函数；若需处理含内嵌 `'\0'` 的原始二进制内存块，请配合阅读姊妹篇 [C/C++ 内存操作五剑客（`mem*`）速查手册](/blog/posts/c-mem-functions-complete-guide/)。
- **核心复杂度**：绝大多数函数为线性时间 **$O(n)$**（`strstr` 最坏 $O(n \cdot m)$），且所有操作均依赖向后扫描直到遇到 `'\0'`。
- **三大安全红线**：① `strcpy`/`strcat` 无缓冲区上限检查，极易溢出；② `strncpy` 截断时不补 `'\0'`、`strncat` 第 3 参数是剩余可追加长度而非总缓冲长度；③ `strtok`/`strerror` 使用内部静态状态，**非线程安全**。
- **一句话选型**：纯 C 工程安全拷贝/拼接首选 **`snprintf`**（或 `strlcpy`/`strlcat`），多线程切分用 `strtok_r` / `strtok_s`；C++ 项目优先使用 [`std::string`](/blog/posts/cpp-stl-string-complete-guide/) 与 `std::string_view`。

## Table of contents

---

## 一、17 个 `str*` 函数一图速查表

> 对照 [cplusplus.com — `<cstring>`](https://cplusplus.com/reference/cstring/)，按官方五大分组列出全部 17 个 `str*` 函数，便于随时速查。

| 分类     | 函数       | 核心签名（C 视角；标注 C++ 双重载）                              | 返回值                     | 复杂度              | 一句话说明与关键提醒                                       |
| :------- | :--------- | :--------------------------------------------------------------- | :------------------------- | :------------------ | :--------------------------------------------------------- |
| **拷贝** | `strcpy`   | `char* strcpy(char* dst, const char* src)`                       | `dst`                      | $O(n)$              | 拷贝至 `'\0'`（含 `'\0'`）；**无越界检查、禁重叠**         |
|          | `strncpy`  | `char* strncpy(char* dst, const char* src, size_t n)`            | `dst`                      | $O(n)$              | 写满 `n` 字节：**源过长不补 `'\0'`，源过短狂填 `'\0'`**    |
| **拼接** | `strcat`   | `char* strcat(char* dst, const char* src)`                       | `dst`                      | $O(m+n)$            | 追加到 `dst` 末尾；**无越界检查、循环调用会 $O(n^2)$**     |
|          | `strncat`  | `char* strncat(char* dst, const char* src, size_t n)`            | `dst`                      | $O(m+n)$            | 至多追加 `n` 字符并**必补 `'\0'`**（需预留 `n+1` 空间）    |
| **比较** | `strcmp`   | `int strcmp(const char* s1, const char* s2)`                     | `<0` / `0` / `>0`          | $O(n)$              | 按无符号字节字典序比较，只判正负零，不判 `±1`              |
|          | `strncmp`  | `int strncmp(const char* s1, const char* s2, size_t n)`          | `<0` / `0` / `>0`          | $O(n)$              | 至多比较前 `n` 字节（常用于前缀判断）                      |
|          | `strcoll`  | `int strcoll(const char* s1, const char* s2)`                    | `<0` / `0` / `>0`          | $O(n)$              | 按当前 `LC_COLLATE` 本地化规则比较                         |
|          | `strxfrm`  | `size_t strxfrm(char* dst, const char* src, size_t n)`           | 转换后长度                 | $O(n)$              | 预转为本地化排序键，使后续可用 `strcmp` 替代多次 `strcoll` |
| **搜索** | `strchr`   | `char* strchr(const char* s, int ch)`（C++ 双 `const` 重载）     | 首个匹配指针 / `NULL`      | $O(n)$              | 正向找字符首次出现位置（**含结尾 `'\0'`**）                |
|          | `strrchr`  | `char* strrchr(const char* s, int ch)`（C++ 双重载）             | 末个匹配指针 / `NULL`      | $O(n)$              | 逆向找字符最后出现位置（取文件名/后缀神器）                |
|          | `strstr`   | `char* strstr(const char* s, const char* sub)`（C++ 双重载）     | 首个子串指针 / `NULL`      | 最坏 $O(n \cdot m)$ | 查找完整子串 `sub` 首次出现位置（`sub==""` 返 `s`）        |
|          | `strspn`   | `size_t strspn(const char* s, const char* accept)`               | 前缀长度                   | $O(n \cdot k)$      | `s` 开头连续**全在 `accept` 内**的字符数                   |
|          | `strcspn`  | `size_t strcspn(const char* s, const char* reject)`              | 前缀长度                   | $O(n \cdot k)$      | `s` 开头连续**全不在 `reject` 内**的字符数（去换行神器）   |
|          | `strpbrk`  | `char* strpbrk(const char* s, const char* accept)`（C++ 双重载） | 首个命中指针 / `NULL`      | $O(n \cdot k)$      | 返回 `s` 中首个属于 `accept` 集合的字符指针                |
|          | `strtok`   | `char* strtok(char* s, const char* delims)`                      | 下一个 token 指针 / `NULL` | $O(n)$              | 分词器：**会原地修改 `s`、跳过空段、非线程安全**           |
| **其他** | `strlen`   | `size_t strlen(const char* s)`                                   | 长度（不含 `'\0'`）        | $O(n)$              | 返回字节长度（**无符号 `size_t`，严禁直接相减比大小**）    |
|          | `strerror` | `char* strerror(int errnum)`                                     | 错误描述静态串             | $O(1)$              | 将 `errno` 错误码转为可读描述（**非线程安全**）            |

---

## 二、拷贝与拼接四函数：`strcpy` / `strncpy` / `strcat` / `strncat`

### 2.1 `strncpy` 与 `strncat` 的三大历史设计大坑

很多初学者以为给 `strcpy`/`strcat` 加上 `n` 就万事大吉，其实它们是 C 标准库里最容易用错的两个函数：

1. **`strncpy(dst, src, n)` 截断时不补 `'\0'`，源过短又猛补零**：
   - 若 `strlen(src) >= n`：`dst` 里**没有 `'\0'`**！必须手动补 `dst[n - 1] = '\0';`；
   - 若 `strlen(src) < n`：它会把剩余字节全部刷成 `0`（往大缓冲拷短串白白耗费 $O(\text{bufsize})$ 时间）。
2. **`strncat(dst, src, n)` 的 `n` 不是目标数组总大小**：
   - `strncat` 保证末尾补 `'\0'`，但 `n` 表示 **最多再追加多少个源字符**！
   - 若 `dst` 已有内容，传 `sizeof(dst)` 会直接溢出，正确上限必须是 **`sizeof(dst) - strlen(dst) - 1`**。
3. **循环调用 `strcat` 的 $O(n^2)$ 性能陷阱**：
   - 每次 `strcat(buf, piece)` 都得从 `buf[0]` 重新线性扫到末尾 `'\0'`，拼 1 万段文字直接变慢上千倍！循环拼接务必自己维护当前末尾偏移 `len`，配合 `snprintf` 或 `memcpy` 推进。

> [!TIP]
> **纯 C99+ 最省心的安全拷贝与拼接方案**：直接用 **`snprintf(dst, sizeof(dst), "%s", src)`**！它 100% 保证以 `'\0'` 结尾、绝不写越界，且返回值就是期望写入的总长度（若返回值 `>= sizeof(dst)` 立刻可知发生了截断）。

```c title="strncpy 补零、strncat 正确传剩余容量与 snprintf 安全拼接"
#include <stdio.h>
#include <string.h>

int main(void) {
    // 1. strncpy 截断保护：必须手动封尾 '\0'
    char small[6];
    strncpy(small, "abcdefgh", sizeof(small) - 1);
    small[sizeof(small) - 1] = '\0';
    printf("strncpy safe: %s\n", small);  // "abcde"

    // 2. strncat 正确传入剩余可用容量（留 1 字节给 '\0'）
    char dst[12] = "hello";
    size_t remain = sizeof(dst) - strlen(dst) - 1;
    strncat(dst, " world!!!", remain);
    printf("strncat safe: %s\n", dst);    // "hello world"

    // 3. 工程最推荐：用 snprintf 追踪偏移 O(n) 安全拼接
    char out[24];
    int pos = 0;
    const char* words[] = {"C", "str", "family"};
    for (int i = 0; i < 3; ++i) {
        int left = (int)sizeof(out) - pos;
        if (left <= 1) break;
        int n = snprintf(out + pos, (size_t)left, "%s%s", i ? "-" : "", words[i]);
        if (n < 0) break;
        pos += (n < left) ? n : (left - 1);
    }
    printf("snprintf join: %s\n", out);   // "C-str-family"
    return 0;
}
```

---

## 三、比较与本地化排序四函数：`strcmp` / `strncmp` / `strcoll` / `strxfrm`

- **`strcmp(s1, s2)`**：按 **`unsigned char`** 逐字节比较，遇到不同字符或 `'\0'` 停止；只判断返回值的正负零（`== 0` 表示相等，`< 0` 表示 `s1 < s2`，`> 0` 表示 `s1 > s2`），**不要写 `== 1` 或 `== -1`**；
- **`strncmp(s1, s2, n)`**：至多比较前 `n` 个字符，非常适合做前缀匹配（如 `strncmp(line, "GET ", 4) == 0`）；
- **`strcoll(s1, s2)`**：依据 `setlocale(LC_COLLATE, ...)` 设置的区域排序规则比较（在默认 `"C"` locale 下等价于 `strcmp`）；
- **`strxfrm(dst, src, n)`**：将 `src` 预先变换成可直接用 `strcmp` 比出本地化顺序的“排序键”；对大量字符串做 `qsort` 时，预先用 `strxfrm` 算一次键比在比较回调里反复调 `strcoll` 快得多（传 `strxfrm(NULL, src, 0)` 可先查出所需缓冲区大小）。

```c title="strcmp、strncmp 前缀检查与 strcoll/strxfrm 演示"
#include <locale.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    // 1. 常规字典序比较与前缀匹配
    printf("strcmp(\"apple\", \"banana\") < 0 ? %d\n", strcmp("apple", "banana") < 0);
    const char* req = "GET /index.html HTTP/1.1";
    printf("is GET? %d\n", strncmp(req, "GET ", 4) == 0);

    // 2. strcoll 与 strxfrm（默认 "C" locale 下演示标准用法）
    setlocale(LC_COLLATE, "C");
    const char* a = "Alpha";
    const char* b = "Beta";
    char ka[32], kb[32];
    size_t la = strxfrm(ka, a, sizeof(ka));
    size_t lb = strxfrm(kb, b, sizeof(kb));
    if (la < sizeof(ka) && lb < sizeof(kb)) {
        printf("strcoll=%d, strcmp(xfrm)=%d\n", strcoll(a, b) < 0, strcmp(ka, kb) < 0);
    }
    return 0;
}
```

---

## 四、搜索与切分七函数：`strchr` / `strrchr` / `strstr` / `strspn` / `strcspn` / `strpbrk` / `strtok`

### 4.1 单字符与子串搜索（`strchr` / `strrchr` / `strstr`）

- **`strchr(s, ch)` / `strrchr(s, ch)`**：分别返回 `ch` 首次 / 最后一次出现的指针，找不到返回 `NULL`。
  - **细节**：终止符 `'\0'` 也算字符串的一部分，因此 `strchr(s, '\0')` 会返回指向末尾 `'\0'` 的指针（等价于 `s + strlen(s)`）；
  - **高频用法**：`strrchr(path, '/')` 快速截取路径文件名，`strrchr(file, '.')` 快速截取文件扩展名；
- **`strstr(haystack, needle)`**：查找完整子串 `needle` 首次出现位置；若 `needle` 为空串 `""`，直接返回 `haystack`。

### 4.2 容易混淆的字符集合三兄弟：`strspn` / `strcspn` / `strpbrk`

| 函数                     | 匹配语义                                   | 返回类型 | 典型一行实战技巧                                             |
| :----------------------- | :----------------------------------------- | :------- | :----------------------------------------------------------- |
| **`strspn(s, accept)`**  | 从开头数，连续**都在 `accept` 内**的长度   | `size_t` | 跳过前导空白：`const char* p = s + strspn(s, " \t");`        |
| **`strcspn(s, reject)`** | 从开头数，连续**都不在 `reject` 内**的长度 | `size_t` | **去 `fgets` 尾换行**：`line[strcspn(line, "\r\n")] = '\0';` |
| **`strpbrk(s, accept)`** | 找首个**属于 `accept` 集合**的字符指针     | `char*`  | 定位第一个标点或分隔符（找不到返 `NULL`）                    |

### 4.3 `strtok` 的四大雷区与安全分词写法

1. **会直接把源字符串中的分隔符改成 `'\0'`**：因此**绝不能传字符串字面量**（字面量在只读段，直接段错误崩溃），必须传入可写字符数组 `char buf[] = "...";`；
2. **连续分隔符会被当作 1 个并跳过空段**：切 `"a,,b"` 只会得到 `"a"`、`"b"`，拿不到中间的空列（CSV 含空字段请改用 `strchr` 或 `strcspn` 手动切）；
3. **内部使用静态指针，不可重入且非线程安全**：禁止在多线程中并发调用，也不能在内外两层循环嵌套调 `strtok`；
4. **线程安全替代**：Linux / POSIX 用 **`strtok_r(s, delims, &saveptr)`**，Windows MSVC 用 **`strtok_s(s, delims, &context)`**。

```c title="搜索切分七函数全演示：路径提取、去换行、跳过空白与 strtok 分词"
#include <stdio.h>
#include <string.h>

int main(void) {
    // 1. strchr / strrchr / strstr
    const char* path = "/var/log/nginx/access.log";
    const char* slash = strrchr(path, '/');
    const char* dot = strrchr(path, '.');
    printf("file=%s, ext=%s, has_nginx=%d\n",
           slash ? slash + 1 : path,
           dot ? dot : "",
           strstr(path, "nginx") != NULL);

    // 2. strspn（跳过前导空白）与 strcspn（一行去 fgets 尾部 \r\n）
    char line[] = "   key=42\r\n";
    line[strcspn(line, "\r\n")] = '\0';
    const char* trimmed = line + strspn(line, " \t");
    const char* eq = strpbrk(trimmed, "=:");
    printf("trimmed=[%s], delim='%c'\n", trimmed, eq ? *eq : '?');

    // 3. strtok 分词（必须传可写数组，不可传字面量！）
    char csv[] = "alice, bob;;charlie";
    printf("tokens:");
    for (char* tok = strtok(csv, ",; "); tok != NULL; tok = strtok(NULL, ",; ")) {
        printf(" [%s]", tok);
    }
    putchar('\n');
    return 0;
}
```

---

## 五、长度与错误信息：`strlen` 与 `strerror`

### 5.1 `strlen` 的三大高频大坑

1. **返回值是无符号 `size_t`，相减会下溢**：
   - 错误写法：`if (strlen(a) - strlen(b) > 0)` —— 当 `a` 比 `b` 短时，`size_t` 减法下溢成接近 `UINT64_MAX` 的巨大正数，**条件永远为真**！
   - 正确写法：**`if (strlen(a) > strlen(b))`**。
2. **不要把 `strlen(s)` 放进循环条件**：
   - `for (size_t i = 0; i < strlen(s); ++i)` 在循环体内若有修改内存的指针写入，编译器无法缓存长度，复杂度悄悄退化为 **$O(n^2)$**；应先 `const size_t n = strlen(s);` 或直接判 `s[i] != '\0'`。
3. **`strlen` vs `sizeof`**：
   - `char buf[64] = "hi";` → `sizeof(buf)` 是编译期数组总字节数 **`64`**，`strlen(buf)` 是运行期扫描到 `'\0'` 的字符数 **`2`**。

### 5.2 `strerror(errnum)` 与线程安全问题

`strerror(errnum)` 将 `<errno.h>` 中的整数错误码（如 `ENOENT`、`ENOMEM`）转换为描述字符串。但标准不要求它线程安全（多实现共用静态缓冲区），**多线程程序应优先使用 POSIX `strerror_r` 或 C11/MSVC `strerror_s`**。

```c title="strlen 无符号比较陷阱与 strerror 演示"
#include <errno.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    const char* a = "hi";
    const char* b = "hello";
    // 正确：直接比较，绝不写成 strlen(a) - strlen(b) > 0
    printf("a longer than b? %d\n", strlen(a) > strlen(b));

    // sizeof vs strlen
    char buf[64] = "hello";
    printf("sizeof=%zu, strlen=%zu\n", sizeof(buf), strlen(buf));

    // strerror 将 errno 转为可读文本
    printf("ENOENT(%d): %s\n", ENOENT, strerror(ENOENT));
    return 0;
}
```

---

## 六、现代 C 扩展与现代 C++ 首选替代对照

| 经典 `<string.h>`  | POSIX / C11 / C23 现代演进                              | 现代 C++ 首选替代                                     |
| :----------------- | :------------------------------------------------------ | :---------------------------------------------------- |
| `strcpy`/`strncpy` | **`snprintf`**、BSD/POSIX `strlcpy`、C11 `strcpy_s`     | `std::string` 拷贝赋值                                |
| `strcat`/`strncat` | **`snprintf`** 追踪偏移、`strlcat`、C11 `strcat_s`      | `std::string::operator+=` / `append`                  |
| `strcmp`/`strncmp` | `strcasecmp`（POSIX 忽略大小写）                        | `==` / `<` / `std::string_view::starts_with`（C++20） |
| `strchr`/`strstr`  | `strcasestr`（GNU 忽略大小写）                          | `std::string::find` / `rfind` / C++23 `contains`      |
| `strspn`/`strcspn` | —                                                       | `find_first_not_of` / `find_first_of`                 |
| `strtok`           | **`strtok_r`**（POSIX）/ **`strtok_s`**（MSVC/C11）     | `std::string_view::find` 循环或 C++20 `views::split`  |
| `strlen`           | **`strnlen`**（POSIX / 带上限防越界）                   | `s.size()`（$O(1)$）                                  |
| `strerror`         | **`strerror_r`**（POSIX）/ **`strerror_s`**（C11）      | `std::error_code::message()` / `std::system_error`    |
| 动态复制字符串     | **`strdup` / `strndup`（C23 正式转正！用完须 `free`）** | `std::string`（RAII 自动管理内存）                    |

---

## 七、高频避坑总检表

| 避坑项                                  | 一句话提醒                                                                                        |
| :-------------------------------------- | :------------------------------------------------------------------------------------------------ |
| **用 `strcpy` / `strcat` 处理外部输入** | 必出缓冲区溢出漏洞；改用 `snprintf(dst, sizeof(dst), ...)`                                        |
| **以为 `strncpy` 会自动补 `'\0'`**      | 源串长度 $\ge n$ 时无 `'\0'`，必须手动 `dst[n - 1] = '\0';`                                       |
| **给 `strncat` 传 `sizeof(dst)`**       | 应传剩余容量 `sizeof(dst) - strlen(dst) - 1`                                                      |
| **把字符串字面量传给 `strtok`**         | 字面量只读，`strtok` 写 `'\0'` 直接段错误；先拷到 `char buf[]`                                    |
| **`strlen(a) - strlen(b) > 0`**         | `size_t` 无符号下溢恒真；一律写成 `strlen(a) > strlen(b)`                                         |
| **传 `NULL` 给任意 `str*` 函数**        | 全部是未定义行为（UB），使用前先判非空                                                            |
| **对二进制数据用 `str*`**               | 遇到 `0x00` 提前截断；二进制内存请改用 [`mem*` 家族](/blog/posts/c-mem-functions-complete-guide/) |

---

## 参考资料

1. [cplusplus.com — `<cstring>` 官方参考总览](https://cplusplus.com/reference/cstring/)
2. [cplusplus.com — `strncpy` 参考文档](https://cplusplus.com/reference/cstring/strncpy/)
3. [cplusplus.com — `strncat` 参考文档](https://cplusplus.com/reference/cstring/strncat/)
4. [cplusplus.com — `strcspn` 参考文档](https://cplusplus.com/reference/cstring/strcspn/)
5. [cplusplus.com — `strtok` 参考文档](https://cplusplus.com/reference/cstring/strtok/)
6. [cplusplus.com — `strlen` 参考文档](https://cplusplus.com/reference/cstring/strlen/)
7. 站内关联阅读：[C/C++ 内存操作五剑客（`mem*`）速查手册](/blog/posts/c-mem-functions-complete-guide/)、[std::string 速查手册](/blog/posts/cpp-stl-string-complete-guide/)
