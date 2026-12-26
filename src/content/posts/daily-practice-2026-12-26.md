---
author: Dwe1l0nthepast
pubDatetime: 2026-12-26T07:25:00Z
title: "日常练习 #01（2026-12-26）：数字反向输出、闰年判断、素数试除与二分查找"
featured: false
draft: false
tags:
  - 数据结构
  - 算法
  - 日常练习
  - 二分查找
  - C++
series:
  name: 数据结构与算法日常练习
  order: 1
description: 《数据结构与算法日常练习》第 1 期打卡记录：整理今日手写与 AC 的 4 道基础算法题——保留前导零的逐位数字反转、闰年规则判定、防溢出 O(√n) 素数试除法，以及左闭右开 [first, last) 区间不变量下的二分查找，并提炼高频边界与防溢出避坑点。
---

把算法专栏拆成两条线并行维护：

- **《数据结构与算法刷题》**：单题深度精讲（多解法演进、思维直觉与多图剖析，如上一篇 [LeetCode 189. 轮转数组](/blog/posts/leetcode-189-rotate-array/)）；
- **《数据结构与算法日常练习》**（本专栏）：记录每天手写与刷过的常规基础题与模板题，聚焦 **代码实现细节、边界条件、区间不变量与防溢出习惯**。

今天（2026-12-26）第 1 期共完成 4 道基础练习：**数字反向输出（保留前导零）**、**闰年判断**、**素数试除法** 与 **二分查找**。先看一张四题核心要点速览图：

![日常练习 #01 核心原理速览图解](../../assets/images/daily-practice-2026-12-26/four-exercises-visual.svg)

---

## 一、数字反向输出（保留前导零）

### 1. 题目要求

输入一个正整数（如四位数），将其按数位反向输出；**如果反向后高位为零，也必须保留前导零**。

- 示例 1：输入 `1234` → 输出 `4321`
- 示例 2：输入 `1000` → 输出 `0001`（注意保留前导零）

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法（C++ ACM 模式，已 AC）：**

```cpp
#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
    while (n) {
        int s = n % 10;
        n /= 10;
        cout << s;
    }
}
```

**进阶规范写法（兼容 `n == 0` 边界）：**

```cpp
#include <iostream>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;

    // 改用 do-while：即使输入 0 也能正常输出 '0'，不再空输出
    do {
        cout << (n % 10);
        n /= 10;
    } while (n > 0);
    cout << '\n';
    return 0;
}
```

> [!NOTE]
> **改进了什么？**
> ① 把 `while (n)` 换成 `do { ... } while (n > 0);`，对正整数效果完全一致，但顺手兜住了 `n == 0` 的边界；② 加上输入成功校验 `if (!(cin >> n))` 与显式换行 `'\n'`、`return 0;`。

### 3. 要点复盘

- **为什么不拼成一个新整数再输出？**
  如果写成 `rev = rev * 10 + n % 10;`，遇到末尾带 `0` 的数字（如 `1000`）时，拼出来的整数 `rev` 会变成 `1`，前导零直接被数值类型吞掉。改用「**剥离一位、立即流式输出一位**」的写法，`1000` 会依次输出 `0`、`0`、`0`、`1`，天然保留前导零。
- **超长数字拓展**：如果输入位数超过 64 位整数上限，或者本身可能带输入前导零，可以直接用 `std::string` 读入再调用 `std::reverse` 倒序输出。
- **复杂度**：循环次数等于十进制位数 $d = \lfloor \log_{10} n \rfloor + 1$，时间 **$O(\log n)$**，空间 **$O(1)$**。

---

## 二、闰年判断

### 1. 题目要求

输入一个年份 `year`，判断它是否为闰年，输出 `"是闰年"` 或 `"不是闰年"`。

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法：**

```cpp
#include <iostream>
using namespace std;

int main() {
    int year;
    cin >> year;
    if ((year % 4 == 0 && year % 100 != 0) || year % 400 == 0) {
        cout << "是闰年" << endl;
    } else {
        cout << "不是闰年" << endl;
    }
    return 0;
}
```

**进阶规范写法（抽离纯函数 + 精简输出）：**

```cpp
#include <iostream>
using namespace std;

bool isLeapYear(int year) {
    return (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0);
}

int main() {
    int year;
    if (!(cin >> year)) return 0;

    cout << (isLeapYear(year) ? "是闰年" : "不是闰年") << '\n';
    return 0;
}
```

> [!NOTE]
> **改进了什么？**
> ① 把核心业务规则抽成语义清晰的纯函数 `isLeapYear(year)`，与 `main()` 的输入输出解耦，方便复用和单测；② 给 `||` 右侧也补上括号更对称，并用 `'\n'` 替代 `endl` 避免频繁刷新输出缓冲区。

### 3. 要点复盘

- **核心口诀**：「**四年一闰，百年不闰，四百年再闰**」。
  - 普通闰年：能被 4 整除且不能被 100 整除（如 `2024`）；
  - 世纪闰年：能被 400 整除（如 `2000` 是闰年，而 `1900`、`2100` 是平年）。
- **历法背后的数学**：地球公转回归年约 `365.2422` 天，公历用 $365 + \frac{1}{4} - \frac{1}{100} + \frac{1}{400} = 365.2425$ 天去逼近，把年均误差压缩到仅 `0.0003` 天（三千多年才差一天）。
- **代码习惯**：将判定逻辑抽成语义清晰的纯函数 `isLeapYear(year)`，并用括号显式标明 `&&` 与 `||` 的分组，既便于复用又零误读风险；输出用 `'\n'` 替代 `endl` 避免不必要的缓冲区刷新。
- **复杂度**：时间 **$O(1)$**，空间 **$O(1)$**。

---

## 三、素数判断（试除法）

### 1. 题目要求

输入一个整数 `num`，编写函数判断它是否为素数（质数），并输出结果。

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法：**

```cpp
#include <iostream>
using namespace std;

bool func(int num) {
    if (num <= 1) return false;
    for (int i = 2; i <= num / i; ++i) { // 等价于 i * i <= num，防溢出
        if (num % i == 0) {
            return false;
        }
    }
    return true;
}

int main() {
    int num;
    cin >> num;
    if (func(num)) {
        cout << "是素数" << endl;
    } else {
        cout << "不是素数" << endl;
    }
    return 0;
}
```

**进阶规范写法（语义命名 + 偶数剪枝提速 2 倍）：**

```cpp
#include <iostream>
using namespace std;

bool isPrime(int num) {
    if (num <= 1) return false;
    if (num == 2) return true;
    if (num % 2 == 0) return false; // 直接排除所有大于 2 的偶数

    // 只试除奇数因子；保留 i <= num / i 防整型溢出
    for (int i = 3; i <= num / i; i += 2) {
        if (num % i == 0) return false;
    }
    return true;
}

int main() {
    int num;
    if (!(cin >> num)) return 0;

    cout << (isPrime(num) ? "是素数" : "不是素数") << '\n';
    return 0;
}
```

> [!NOTE]
> **改进了什么？**
> ① 函数名从泛化的 `func` 改为见名知意的 `isPrime`；② 初版里 `i <= num / i` 的防溢出细节已经写得非常棒，规范版在此基础上加了偶数特判与 `i += 2` 步进，试除次数直接减半。

### 3. 要点复盘

- **特判底线与偶数剪枝**：先排除 `num <= 1`（负数、0、1 均非素数），再特判 `2` 并直接过滤所有大于 `2` 的偶数；循环从 `3` 开始每次步进 `i += 2`，直接把试除次数砍掉一半！
- **为什么只枚举到 $\sqrt{\text{num}}$？**
  如果 `num` 是合数，可分解为 $\text{num} = a \times b$（$1 < a \le b < \text{num}$）。那么较小的那个因子必定满足 $a \le \sqrt{\text{num}}$——否则 $a \times b > \sqrt{\text{num}} \cdot \sqrt{\text{num}} = \text{num}$，矛盾。因此只要在 $[2, \sqrt{\text{num}}]$ 内找不到约数，就一定是素数。
- **工程亮点：`i <= num / i` 防整型溢出！**
  相比写成 `i * i <= num`，当 `num` 接近 32 位有符号整数上限 `INT_MAX`（$2^{31} - 1 = 2147483647$，它本身正好是梅森素数！）时，循环推进到 `i = 46341` 后，`i * i = 2147488281` 会直接 **有符号整数溢出（未定义行为 UB）**！而 `i <= num / i` 既彻底规避了乘法溢出，又避免了调用浮点函数 `sqrt(num)` 带来的精度隐患与额外开销。
- **复杂度**：时间 **$O(\sqrt{n})$**，空间 **$O(1)$**（更多关于根号阶与其他复杂度的对比，可回顾 [《时间复杂度完全指南》](/blog/posts/time-complexity-complete-guide/)）。

---

## 四、二分查找（左闭右开写法）

### 1. 题目要求

给定一个 **升序有序数组** 和目标值，返回目标值在数组中的下标；若不存在，返回 `-1`。

### 2. 代码对比：初版写法 vs 规范优化版

**我的初版写法：**

```cpp
int find(vector<int>& v, int key) {
    int first = 0, last = v.size();
    while (first < last) {
        int mid = (first + last) / 2;
        if (v[mid] < key) {
            first = mid + 1;
        } else if (v[mid] > key) {
            last = mid;
        } else {
            return mid;
        }
    }
    return -1;
}
```

**进阶规范写法（防溢出 + 只读引用 + 避重名）：**

```cpp
#include <vector>
using namespace std;

// 在升序数组 nums 的左闭右开区间 [first, last) 内查找 target
int binarySearch(const vector<int>& nums, int target) {
    int first = 0;
    int last = static_cast<int>(nums.size());

    while (first < last) {
        int mid = first + (last - first) / 2; // 防 first + last 加法溢出
        if (nums[mid] < target) {
            first = mid + 1;                  // 缩小到 [mid + 1, last)
        } else if (nums[mid] > target) {
            last = mid;                       // 缩小到 [first, mid)
        } else {
            return mid;
        }
    }
    return -1;
}
```

> [!NOTE]
> **改进了什么？**
> ① **防加法溢出**：把 `(first + last) / 2` 升级为 `first + (last - first) / 2`（与第 3 题的 `i <= num / i` 并称「防溢出双璧」，也是当年 JDK `Arrays.binarySearch` 潜伏 9 年的著名 Bug）；② **只读引用 `const vector<int>&`**：承诺不修改原数组，支持传入常量数组；③ **避开标准库重名**：把 `find` 改为 `binarySearch`，防止在 `using namespace std;` 下与 `<algorithm>` 中的 `std::find` 冲突；④ 显式 `static_cast<int>(nums.size())` 消除有符号/无符号隐式转换告警。

### 3. 要点复盘：吃透「左闭右开 `[first, last)`」区间不变量

写二分查找最容易卡壳的地方，从来不是思路本身，而是「`while` 写 `<` 还是 `<=`」「更新右边界写 `mid` 还是 `mid - 1`」。这份代码采用的是 C++ STL 与算法里最优雅的 **左闭右开 `[first, last)`** 风格（设计哲学可联动站内文章 [《为什么 Python 的 range() 是左闭右开的？》](/blog/posts/why-python-range-is-half-open/)）：

只要死守 **「目标如果存在，一定落在 `[first, last)` 内」** 这一条循环不变量，所有细节都会自动推导出来：

| 对比维度                 | 左闭右开 `[first, last)`（本次写法）                    | 左闭右闭 `[left, right]`                    |
| :----------------------- | :------------------------------------------------------ | :------------------------------------------ |
| **初始边界**             | `first = 0, last = nums.size()`                         | `left = 0, right = nums.size() - 1`         |
| **空区间判定**           | `first == last` 即 `[x, x)` 为空                        | `left > right` 才为空                       |
| **循环条件**             | `while (first < last)`                                  | `while (left <= right)`                     |
| **`nums[mid] < target`** | `first = mid + 1`（新区间 `[mid+1, last)`）             | `left = mid + 1`（新区间 `[mid+1, right]`） |
| **`nums[mid] > target`** | `last = mid`（新区间 `[first, mid)`，右开已排除 `mid`） | `right = mid - 1`（新区间 `[left, mid-1]`） |

- **复杂度**：每轮排除一半区间，时间 **$O(\log n)$**，空间 **$O(1)$**。

---

## 今日复盘汇总

| 题目                | 核心技巧 / 不变量                    | 时间复杂度       | 空间复杂度 | 关键避坑点                                     |
| :------------------ | :----------------------------------- | :--------------- | :--------- | :--------------------------------------------- |
| **1. 数字反向输出** | `% 10` 取个位流式输出 + `/= 10` 降位 | $O(\log_{10} n)$ | $O(1)$     | 直接输出以保留前导零；输入 `0` 时用 `do-while` |
| **2. 闰年判断**     | `(y%4==0 && y%100!=0) \|\| y%400==0` | $O(1)$           | $O(1)$     | 整百年（如 1900）不是闰年，需被 400 整除才算   |
| **3. 素数试除法**   | 围绕 $\sqrt{n}$ 成对因子剪枝         | $O(\sqrt{n})$    | $O(1)$     | 特判 `num <= 1`；用 `i <= num / i` 防乘法溢出  |
| **4. 二分查找**     | 左闭右开区间不变量 `[first, last)`   | $O(\log_2 n)$    | $O(1)$     | 严守 `<` 与 `last = mid`；推荐防加法溢出 `mid` |
