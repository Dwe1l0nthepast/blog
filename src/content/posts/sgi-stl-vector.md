---
author: Dwe1l0nthepast
pubDatetime: 2027-01-02T14:45:00Z
title: "SGI STL 源码剖析 #03：stl_vector.h —— 三指针内存模型、2 倍扩容、区间插入与异常安全全解"
featured: false
draft: false
tags:
  - C++
  - STL
  - 源码剖析
  - 数据结构
  - 内存管理
  - 模板编程
series:
  name: SGI STL 源码剖析
  order: 3
description: 《SGI STL 源码剖析》专栏第 3 篇！逐行拆解 1996 年 HP/SGI STL 3.0 完整 534 行 stl_vector.h 源码：讲透 start/finish/end_of_storage 三指针与「已构造区 vs 未初始化区」双区铁律、stl_uninitialized.h 分层异常回滚、为什么填充构造要重载 int/long 防模板劫持、insert_aux 防自引用拷贝与 2 倍扩容机制、insert(pos, n, x) 按 elems_after 分类搬移的精妙设计，并深挖原版源码中一处真实的构造异常泄漏暗坑与现代 C++ noexcept 移动扩容演进。
---

前两篇我们先把 SGI STL 最底层的两块基石啃透了：

- [SGI STL 源码剖析 #01：stl_construct.h](/blog/posts/sgi-stl-construct-and-destroy/) —— 用 Placement New 与 `__type_traits` 管好了对象的**盖房（`construct`）与拆房（`destroy`）**；
- [SGI STL 源码剖析 #02：stl_alloc.h](/blog/posts/sgi-stl-two-level-allocator/) —— 用双层空间配置器与 16 条自由链表管好了原始字节内存的**地皮批发与回收（`allocate` / `deallocate`）**。

从这一篇起，我们正式进入 STL 容器世界，迎来的第一位主角正是使用率最高、也最适合检验前两篇地基是否扎实的序列容器——**`stl_vector.h`**（整份内部头文件仅 534 行，干净利落，堪称 C++ 经典工程范本）。

> [!NOTE]
> **与站内实战手册的分工**：如果你需要日常开发查 API 签名、重载和避坑清单，请直接翻 [C++ STL std::vector 速查与实战手册](/blog/posts/cpp-stl-vector-complete-guide/)；本文则聚焦于 **SGI STL 3.0 原版 `stl_vector.h` 逐段源码剖析**，带你彻底看清每一行代码背后的内存边界、泛型技巧与异常安全博弈。

在正式进入 `stl_vector.h` 之前，先看一眼标准头文件 `<vector>` 的内部拼装关系——你会发现我们前两篇学的内容瞬间全连成了一张网：

```cpp title="vector (SGI STL 3.0)"
#include <stl_algobase.h>      // copy / copy_backward / fill / swap / equal / lexicographical_compare
#include <stl_alloc.h>         // #02：双层空间配置器与 simple_alloc
#include <stl_construct.h>     // #01：construct / destroy
#include <stl_uninitialized.h> // uninitialized_copy / uninitialized_fill_n
#include <stl_vector.h>        // 本篇主角：vector<T, Alloc>
#include <stl_bvector.h>       // 独立的位压缩容器 bit_vector / vector<bool>
```

## Table of contents

---

## 一、骨架全景：三根原生指针、零开销迭代器与双区铁律

打开 `stl_vector.h`，去掉文件头部的版权声明与 SGI MIPSpro 编译器告警抑制宏（`#pragma set woff 1174`），首先映入眼帘的是类定义与核心成员变量：

```cpp title="stl_vector.h — 型别定义与三指针核心骨架"
template <class T, class Alloc = alloc>
class vector {
public:
  typedef T value_type;
  typedef value_type* pointer;
  typedef const value_type* const_pointer;
  typedef value_type* iterator;             // [!code highlight]
  typedef const value_type* const_iterator; // [!code highlight]
  typedef value_type& reference;
  typedef const value_type& const_reference;
  typedef size_t size_type;
  typedef ptrdiff_t difference_type;

#ifdef __STL_CLASS_PARTIAL_SPECIALIZATION
  typedef reverse_iterator<const_iterator> const_reverse_iterator;
  typedef reverse_iterator<iterator> reverse_iterator;
#else
  typedef reverse_iterator<const_iterator, value_type, const_reference,
                           difference_type> const_reverse_iterator;
  typedef reverse_iterator<iterator, value_type, reference, difference_type>
          reverse_iterator;
#endif

protected:
  typedef simple_alloc<value_type, Alloc> data_allocator; // 来自 #02 的按元素包装层
  iterator start;          // 目前已使用空间的头
  iterator finish;         // 目前已使用空间的尾（最后一个有效元素的下一位）
  iterator end_of_storage; // 目前可用连续空间的尾（容量边界）
  // ...
};
```

别小看这不到 30 行声明，它直接定下了 `vector` 全部的性能基因：

### 1. 为什么 `vector::iterator` 直接就是原生指针 `T*`？

在 SGI STL 中，`vector` 的迭代器连一层封装类都不写，直接 `typedef value_type* iterator;`。原因很纯粹：

- `vector` 底层维护的是**一块物理连续的线性内存**；
- 原生指针 `T*` 天生就完整支持 **随机访问迭代器（Random Access Iterator）** 的所有操作：`*`、`->`、`++`、`--`、`+ n`、`- n`、`it2 - it1`、`[]` 与 `<` 比较；
- 配合 `iterator_traits<T*>` 的偏特化（以及 `stl_algobase.h` 中对 `T*` 的 `__copy_dispatch<T*, T*>` 特化），STL 算法会自动识别出这是原生连续指针，对 POD 类型直接把拷贝降维成 C 库的 `memmove`！

> [!TIP]
> **顺手看懂 `reverse_iterator` 的条件编译**：如果编译器支持类模板偏特化（`__STL_CLASS_PARTIAL_SPECIALIZATION`），`reverse_iterator<iterator>` 内部就能通过 `iterator_traits<iterator>` 自动萃取出 `value_type` 等型别；在不支持偏特化的上古编译器上，就只能手动把 4 个型别参数全塞进去。

### 2. 三指针双区内存模型（读懂全篇的总钥匙）

`vector` 对象本身极度轻量：`data_allocator` 是全静态函数的空壳 `typedef`，占 0 字节，所以一个 `vector` 栈对象里**只有 3 根指针**（64 位下恒为 **24 字节**，32 位下恒为 **12 字节**，对比我们手写的 [C 语言动态顺序表](/blog/posts/ds-impl-01-dynamic-seqlist/) 的 `data + size + capacity` 三元组，指针方案少了一次乘法和偏移计算）。

更重要的是，这三根指针把堆上的连续内存严格劈成了**生熟分明的两块区域**：

![SGI STL vector 三指针与双区内存模型](../../assets/images/sgi-stl-vector/vector-three-pointers-and-layout.svg)

记住图中下半部分的**两条铁律**，后面哪怕遇到最复杂的 `operator=`、`insert_aux` 和批量 `insert`，你也能一眼看穿作者为什么要那样写：

> [!IMPORTANT]
> **理解整份 `stl_vector.h` 的总纲（生熟分界线）**：
>
> - **已构造对象区 `[start, finish)`**：里面住着活生生的对象。修改它们必须走**赋值**（`*p = x`、`copy`、`copy_backward`、`fill`），清理它们必须走**析构**（`destroy`）；绝不能直接 `construct` 覆盖，否则活对象持有的资源会泄漏。
> - **未初始化生肉区 `[finish, end_of_storage)`**：里面是刚从 `stl_alloc.h` 批来的原始比特。往里放新元素必须走**定位构造**（`construct`、`uninitialized_copy`、`uninitialized_fill_n`）；绝不能直接 `*p = x`，否则非平凡类型的 `operator=` 试图释放野指针会当场崩溃！

### 3. 一组 $O(1)$ 基础查询与底层释放接口

有了三根指针，所有基础查询几乎都是一行指针算术：

```cpp title="stl_vector.h — 基础访问与容量查询"
iterator begin() { return start; }
iterator end()   { return finish; }
reverse_iterator rbegin() { return reverse_iterator(end()); }
reverse_iterator rend()   { return reverse_iterator(begin()); }

size_type size() const     { return size_type(end() - begin()); }
size_type capacity() const { return size_type(end_of_storage - begin()); }
bool empty() const         { return begin() == end(); }
size_type max_size() const { return size_type(-1) / sizeof(T); } // 无符号回绕得 SIZE_MAX

reference operator[](size_type n) { return *(begin() + n); } // 不做越界检查
reference front() { return *begin(); }
reference back()  { return *(end() - 1); }

void deallocate() {
  if (start) data_allocator::deallocate(start, end_of_storage - start); // [!code highlight]
}
```

> [!NOTE]
> **注意 `deallocate()` 的第二个参数**：它传的是 `end_of_storage - start`（即 **`capacity()`**），而不是 `size()`！回想上一篇 `#02` 讲过的铁律：SGI 第二级配置器释放小块内存时，**必须归还与当初申请时一模一样的字节数**，否则会塞错自由链表导致堆损坏。

---

## 二、幕后功臣：`allocate_and_*` 与 `stl_uninitialized.h` 的分层回滚

在看构造和扩容之前，先扫一眼 `vector` 内部最常用的两个 `protected` 辅助函数：

```cpp title="stl_vector.h — 分配并初始化的强异常安全封装"
iterator allocate_and_fill(size_type n, const T& x) {
  iterator result = data_allocator::allocate(n);
  __STL_TRY {
    uninitialized_fill_n(result, n, x);
    return result;
  }
  __STL_UNWIND(data_allocator::deallocate(result, n));
}

template <class ForwardIterator>
iterator allocate_and_copy(size_type n, ForwardIterator first, ForwardIterator last) {
  iterator result = data_allocator::allocate(n);
  __STL_TRY {
    uninitialized_copy(first, last, result);
    return result;
  }
  __STL_UNWIND(data_allocator::deallocate(result, n));
}
```

这里的 `__STL_TRY` 和 `__STL_UNWIND(action)` 来自 `stl_config.h`：当开启异常支持时，它们分别展开为 `try` 与 `catch(...) { action; throw; }`。

它们与 `stl_uninitialized.h` 联手构成了一套教科书级的 **两层 Commit-or-Rollback（要么全成功，要么全回滚）机制**：

1. **内层（`stl_uninitialized.h` 管对象）**：
   - 先用 `#01` 同款的 `__type_traits<T>::is_POD_type` 做编译期标签分派：
     - 若是 **POD 类型**（`__true_type`），直接转发给 `copy` / `fill_n`（对于 `char*`、`wchar_t*` 和平凡赋值指针，底层直接一步 `memmove` 搞定，绝不抛异常）；
     - 若是 **非 POD 类型**（`__false_type`），循环调用 `construct(&*cur, *first)`；一旦第 $k$ 个对象的拷贝构造抛异常，内层的 `__STL_UNWIND(destroy(result, cur))` 会把前 $k - 1$ 个已构造对象全部析构干净，再把异常继续往上抛！
2. **外层（`allocate_and_*` 管地皮）**：
   - 接住内层重新抛出的异常后，外层 `__STL_UNWIND` 立刻执行 `data_allocator::deallocate(result, n)`，把整块刚申请的原始内存原样退还，再继续向外抛出。

结果极其干净：**既不漏析构任何一个半成品对象，也不泄漏一个字节的堆内存**。

---

## 三、构造、析构与赋值：藏在重载签名里的编译器暗战

### 1. 默认、填充与拷贝构造

```cpp title="stl_vector.h — 构造函数全家桶"
vector() : start(0), finish(0), end_of_storage(0) {}
vector(size_type n, const T& value) { fill_initialize(n, value); }
vector(int n, const T& value)       { fill_initialize(n, value); } // [!code highlight]
vector(long n, const T& value)      { fill_initialize(n, value); } // [!code highlight]
explicit vector(size_type n)        { fill_initialize(n, T()); }

vector(const vector<T, Alloc>& x) {
  start = allocate_and_copy(x.end() - x.begin(), x.begin(), x.end());
  finish = start + (x.end() - x.begin());
  end_of_storage = finish;
}

~vector() {
  destroy(start, finish); // 先拆房（#01）
  deallocate();           // 再还地皮（#02）
}
```

这段代码里藏着三个非常精彩的细节：

1. **默认构造零开销**：三根指针全置 `0`，**完全不触发任何堆分配**。
2. **`explicit vector(size_type n)`**：用 `explicit` 防止诸如 `vector<int> v = 10;` 或函数传参时的意外隐式类型转换。
3. **拷贝构造只按 `x.size()` 申请，不按 `x.capacity()` 申请**：
   - 假如 `v` 曾经扩容到 `capacity = 10000`，后来 `clear()` 又只塞了 10 个元素，拷贝构造出来的新对象 `capacity` 恰好只有 `10`！
   - 这正是 C++98 时代（还没有 `shrink_to_fit()` 之前）著名的 **“swap 缩容大法”** 的源码原理：
     ```cpp
     vector<int>(v).swap(v); // 用拷贝构造造一个紧密贴合的临时对象，再 O(1) 交换三根指针！
     ```

### 2. 灵魂拷问：为什么要写三个几乎一模一样的填充构造（`size_type` / `int` / `long`）？

很多第一次读源码的人看到那三行都会皱眉：`size_type` 本身就能隐式接收 `int` 和 `long`，这不是画蛇添足吗？

**绝不是！这是为了对抗紧随其后的成员模板区间构造函数！**

看看紧跟在下面的区间构造函数：

```cpp title="stl_vector.h — 成员模板区间构造"
#ifdef __STL_MEMBER_TEMPLATES
template <class InputIterator>
vector(InputIterator first, InputIterator last) :
  start(0), finish(0), end_of_storage(0)
{
  range_initialize(first, last, iterator_category(first));
}
#endif
```

现在设想用户写下这句再普通不过的代码：

```cpp
vector<int> v(10, 5); // 想要 10 个值为 5 的 int！
```

在 C++ 中，字面量 `10` 和 `5` 的类型都是 **`int`**（不是 `size_t` / `unsigned long`）。如果类里**只有** `vector(size_type, const int&)` 和模板 `vector(InputIterator, InputIterator)`：

- 选 `vector(size_type, const int&)`：第 1 个实参需要 `int -> size_t` 的**隐式类型转换**；
- 选模板 `vector<int>(int, int)`：推导出 `InputIterator = int`，**完美精确匹配（零转换）**！

于是编译器会毫不犹豫地**劫持**掉你的调用，一头扎进 `range_initialize(10, 5, iterator_category(10))`，对整数 `10` 取迭代器类别，瞬间爆出满屏恐怖的模板报错！

为了拦住 `int` 和 `long` 这两个最高频的整型字面量，1996 年的 SGI STL 便补上了 `int` 和 `long` 两个非模板重载（下文 `insert(pos, int/long n, x)` 出于完全相同的原因也补了两个重载）。

> [!TIP]
> **这种补丁并不完美**：如果用户写 `vector<short> v(short(10), short(5))`，依然会逃过 `int`/`long` 重载撞进区间模板里！因此在后来的 SGI STL 3.3 中，作者引入了 `_Is_integer<InputIterator>` 编译期标签分派彻底根治；到了现代 C++11/20，标准库则改用 `std::enable_if` / Concepts（要求模板参数满足 `std::input_iterator`）优雅解决。

### 3. `range_initialize`：对单遍流与多遍容器的编译期分流

区间构造函数调用 `range_initialize(first, last, iterator_category(first))`，再一次祭出 **Tag Dispatching（标签分派）**：

```cpp title="stl_vector.h — 迭代器类别分派初始化"
// 分支 1：单遍输入迭代器（如 istream_iterator），无法提前遍历测距
template <class InputIterator>
void range_initialize(InputIterator first, InputIterator last,
                      input_iterator_tag) {
  for ( ; first != last; ++first)
    push_back(*first);
}

// 分支 2：前向及以上迭代器（Forward / Bidirectional / RandomAccess 均继承自此标签）
template <class ForwardIterator>
void range_initialize(ForwardIterator first, ForwardIterator last,
                      forward_iterator_tag) {
  size_type n = 0;
  distance(first, last, n);              // 先安全走一遍算出精确长度 n
  start = allocate_and_copy(n, first, last); // 一次性精准申请，零多余扩容！
  finish = start + n;
  end_of_storage = finish;
}
```

这里巧妙利用了 STL 五大迭代器标签的**结构体继承关系**：`random_access_iterator_tag` 继承自 `bidirectional_iterator_tag`，后者又继承自 `forward_iterator_tag`。因此链表、红黑树、数组指针全都会自动命中更高效的分支 2，**一次性精准分配，彻底避免反复扩容拷贝**；只有像标准输入流 `istream_iterator` 这种“读过就消失、不能回头测距”的单遍迭代器，才老老实实走分支 1 逐个 `push_back`。

### 4. `operator=` 拷贝赋值：紧贴「生熟分界线」的三分支复用

```cpp title="stl_vector.h — 拷贝赋值运算符的精细三分支"
template <class T, class Alloc>
vector<T, Alloc>& vector<T, Alloc>::operator=(const vector<T, Alloc>& x) {
  if (&x != this) { // 防自赋值
    if (x.size() > capacity()) {
      // 情形 1：现有容量装不下 → 另起炉灶（先成功拷贝再毁旧，强异常安全）
      iterator tmp = allocate_and_copy(x.end() - x.begin(),
                                       x.begin(), x.end());
      destroy(start, finish);
      deallocate();
      start = tmp;
      end_of_storage = start + (x.end() - x.begin());
    }
    else if (size() >= x.size()) {
      // 情形 2：当前已构造元素够多 → 直接覆盖赋值，析构尾部多余元素
      iterator i = copy(x.begin(), x.end(), begin());
      destroy(i, finish);
    }
    else {
      // 情形 3：size() < x.size() <= capacity() → 复用空间，但必须按生熟区切两半！
      copy(x.begin(), x.begin() + size(), start);                 // 已构造区：走赋值
      uninitialized_copy(x.begin() + size(), x.end(), finish);    // 生肉区：走定位构造
    }
    finish = start + x.size();
  }
  return *this;
}
```

看**情形 3**，是不是瞬间呼应了第一章的**双区铁律**？明明容量够用不用扩容，却偏偏要拆成 `copy` + `uninitialized_copy` 两步——正是因为 `[start, finish)` 里是活对象必须赋值，而 `[finish, start + x.size())` 是未初始化生肉必须定位构造！

---

## 四、尾插、单点插入与 2 倍扩容：`push_back`、`insert` 与 `insert_aux`

先看两个对外入口如何统一汇流到 `insert_aux`：

```cpp title="stl_vector.h — push_back 与单元素 insert 入口"
void push_back(const T& x) {
  if (finish != end_of_storage) {
    construct(finish, x); // 快路径：有空位，直接原地 Placement New，O(1)
    ++finish;
  }
  else
    insert_aux(end(), x); // 慢路径：满了，走扩容
}

iterator insert(iterator position, const T& x) {
  size_type n = position - begin(); // [!code highlight] 先记下相对偏移！
  if (finish != end_of_storage && position == end()) {
    construct(finish, x);
    ++finish;
  }
  else
    insert_aux(position, x);
  return begin() + n;               // [!code highlight] 即使扩容换了新地址，begin()+n 依然有效！
}
```

> [!TIP]
> 留意 `insert` 的第一行 `size_type n = position - begin();` 和最后一行 `return begin() + n;`！
> 如果 `insert_aux` 触发了扩容，原指针 `position` 会立刻沦为悬垂野指针。提前存下相对偏移量 `n`，无论是否搬家，`begin() + n` 都能精准返回指向新元素的有效迭代器。

接着看全篇核心引擎 **`insert_aux(iterator position, const T& x)`** 完整源码：

```cpp title="stl_vector.h — insert_aux 完整实现"
template <class T, class Alloc>
void vector<T, Alloc>::insert_aux(iterator position, const T& x) {
  if (finish != end_of_storage) {
    // 分支 A：尚有备用空间（仅在中间插入时进入）
    construct(finish, *(finish - 1));                // 1. 尾元素定位构造进生肉区
    ++finish;
    T x_copy = x;                                    // [!code highlight] 2. 防自引用拷贝！
    copy_backward(position, finish - 2, finish - 1); // 3. 已构造区从后往前右移
    *position = x_copy;                              // 4. 目标槽位已构造，直接赋值
  }
  else {
    // 分支 B：空间已满，触发 2 倍扩容
    const size_type old_size = size();
    const size_type len = old_size != 0 ? 2 * old_size : 1; // [!code highlight]
    iterator new_start = data_allocator::allocate(len);
    iterator new_finish = new_start;
    __STL_TRY {
      new_finish = uninitialized_copy(start, position, new_start); // 段 ①：插入点之前
      construct(new_finish, x);                                    // 段 ②：新元素 x
      ++new_finish;
      new_finish = uninitialized_copy(position, finish, new_finish); // 段 ③：插入点之后
    }
#ifdef __STL_USE_EXCEPTIONS
    catch(...) {
      destroy(new_start, new_finish);              // 只析构新空间中已成功构造的前缀
      data_allocator::deallocate(new_start, len);  // 归还新申请的内存块
      throw;
    }
#endif
    destroy(begin(), end()); // 析构旧缓冲区全部元素
    deallocate();            // 归还旧缓冲区内存
    start = new_start;
    finish = new_finish;
    end_of_storage = new_start + len;
  }
}
```

把这两条路径画成全景图，每一个指针移动和异常保护节点都会变得一目了然：

![insert_aux 双分支：原地搬移与 2 倍扩容异常安全机制](../../assets/images/sgi-stl-vector/insert-aux-and-reallocation.svg)

这里有 **4 个必须嚼烂的硬核知识点**：

### 1. 分支 A 里为什么要多此一举写 `T x_copy = x;`？

思考一下如果用户写出下面这行完全合法的 C++ 代码会发生什么：

```cpp
vector<string> v = {"a", "b", "c", "d"}; // 假设 capacity == 8
v.insert(v.begin() + 1, v[2]);           // 插入自身元素 "c" 的引用！
```

参数 `x` 是 `const T&` 引用，它绑定的物理地址就是 `&v[2]`，恰好落在 `[position, finish)` 的搬移区间内！

- 如果不先备份 `T x_copy = x;`，第 3 步 `copy_backward` 会把 `v[1]`（`"b"`）右移覆写到 `v[2]` 上——`x` 所指的内容当场被改成了 `"b"`！
- 紧接着执行 `*position = x;` 时，插进去的就会变成错误的 `"b"` 而不是 `"c"`！

短短一行 `T x_copy = x;`，悄无声息地化解了极其隐蔽的 **自引用别名（Self-Aliasing）** 陷阱。

### 2. 分支 A 为什么用 `copy_backward` 而不是 `copy`？

因为源区间 `[position, finish - 2)` 与目标区间 `[position + 1, finish - 1)` **向右重叠**：如果从左往右用 `copy`，刚把 `v[1]` 写到 `v[2]`，就会把还没来得及读出来的原 `v[2]` 覆盖掉（最后整段全变成 `v[1]`）。`copy_backward` 从尾到头倒序搬移（对 POD 指针类型经 `__copy_backward_t` 依然自动降维成支持重叠区间的 `memmove`），完美避免踩踏。

### 3. 分支 B 为什么按 **2 倍**扩容（`0 → 1 → 2 → 4 → 8 → 16`）？

- **摊还 $O(1)$ 的数学本质**：假设连续执行 $N = 2^k$ 次 `push_back`，每次满容时拷贝的元素数量之和是一个等比数列：
  $$1 + 2 + 4 + \dots + 2^{k-1} = 2^k - 1 < N$$
  平摊到每一次 `push_back` 上，平均额外的搬家成本严格小于 **1 次拷贝**，因此尾插均摊时间复杂度为 $O(1)$（如果每次只固定加常数容量如 `+10`，总拷贝量将退化为 $O(N^2)$！）。
- **为什么有的库（如 MSVC `std::vector`、Meta Folly `fbvector`）选 1.5 倍而非 2 倍？**
  - **2 倍增长（SGI STL / GCC `libstdc++`）**：搬家次数更少、乘法只需左移 1 位；但有一个数学性质——前面所有释放掉的旧块面积总和永远小于下一次需要的新块：
    $$1 + 2 + 4 + \dots + 2^{k-1} = 2^k - 1 < 2^k$$
    这意味着**哪怕旧块全部相邻合并，也永远装不下下一次扩容的新数组**，缓存局部性与内存复用率略差。
  - **1.5 倍增长（因子小于黄金分割比 $\phi \approx 1.618$）**：经过几次扩容后，前面释放的旧块总面积就能超过新块（例如 $1 + 1.5 + 2.25 = 4.75 > 3.375$），堆分配器可以直接复用先前释放的连续空闲内存，降低峰值内存占用。两者是典型的**时间 vs 空间权衡**。

### 4. 分支 B 的精准异常回滚与迭代器失效

注意 `new_finish` 在 `__STL_TRY` 中是**每做完一段就立刻推进一次**的：

- 若段 ① 抛异常，内层 `uninitialized_copy` 自己已回滚，`new_finish` 仍等于 `new_start`，`catch(...)` 里的 `destroy(new_start, new_start)` 是空操作，接着释放新内存；
- 若段 ② `construct` 抛异常，`new_finish` 停在段 ① 末尾，`catch(...)` 精准析构段 ① 并释放新内存；
- 若段 ③ 抛异常，内层回滚段 ③ 的半成品，外层 `catch(...)` 精准析构段 ① + 段 ② 并释放新内存；
- **整个过程中旧缓冲区 `[start, finish)` 纹丝未动！** 这就是高标准的 **强异常安全保证（Strong Exception Guarantee）**。

而一旦 3 段全部成功，`destroy(begin(), end()); deallocate();` 会彻底销毁并归还旧空间——**这也从源码层面彻底解释了为什么 `vector` 扩容会导致所有旧迭代器、指针和引用瞬间全部失效**。

---

## 五、全篇最烧脑的 40 行：批量插入 `insert(pos, n, x)` 与 `range_insert`

如果说 `insert_aux` 是热身，那么 `insert(iterator position, size_type n, const T& x)` 就是整份 `stl_vector.h` 里**最考验空间想象力、也最能体现 STL 严谨美学**的一段代码。先看原版源码：

```cpp title="stl_vector.h — 批量填充插入 insert(position, n, x)"
template <class T, class Alloc>
void vector<T, Alloc>::insert(iterator position, size_type n, const T& x) {
  if (n != 0) {
    if (size_type(end_of_storage - finish) >= n) {
      // 【大分支 A】备用空间足够容纳 n 个新元素，无需扩容！
      T x_copy = x; // 同样必须先备份，防 v.insert(pos, 5, v[0]) 自引用！
      const size_type elems_after = finish - position; // 插入点之后现有元素个数
      iterator old_finish = finish;
      if (elems_after > n) {
        // 情形 1：插入点后原有元素 > 新增个数 n
        uninitialized_copy(finish - n, finish, finish);
        finish += n;
        copy_backward(position, old_finish - n, old_finish);
        fill(position, position + n, x_copy);
      }
      else {
        // 情形 2：插入点后原有元素 <= 新增个数 n
        uninitialized_fill_n(finish, n - elems_after, x_copy);
        finish += n - elems_after;
        uninitialized_copy(position, old_finish, finish);
        finish += elems_after;
        fill(position, old_finish, x_copy);
      }
    }
    else {
      // 【大分支 B】备用空间不足，必须重新申请内存！
      const size_type old_size = size();
      const size_type len = old_size + max(old_size, n); // [!code highlight]
      iterator new_start = data_allocator::allocate(len);
      iterator new_finish = new_start;
      __STL_TRY {
        new_finish = uninitialized_copy(start, position, new_start);
        new_finish = uninitialized_fill_n(new_finish, n, x);
        new_finish = uninitialized_copy(position, finish, new_finish);
      }
#ifdef __STL_USE_EXCEPTIONS
      catch(...) {
        destroy(new_start, new_finish);
        data_allocator::deallocate(new_start, len);
        throw;
      }
#endif
      destroy(start, finish);
      deallocate();
      start = new_start;
      finish = new_finish;
      end_of_storage = new_start + len;
    }
  }
}
```

### 1. 为什么不扩容分支（大分支 A）偏要比较 `elems_after` 和 `n`？

答案依然回到第一章的**生熟分界线 `old_finish`**：左边的槽位已经构造了活对象（必须用 `copy_backward` / `fill` 赋值），右边的槽位是生肉（必须用 `uninitialized_copy` / `uninitialized_fill_n` 定位构造）。

对照下面这张图，两秒就能彻底秒懂：

![insert(position, n, x) 不扩容时的两种内存搬移情形](../../assets/images/sgi-stl-vector/range-insert-two-cases.svg)

- **情形 1（`elems_after > n`，例：`elems_after = 4, n = 2`）**：
  - 腾出的 `n` 个新坑 `[pos, pos + n)` **全部落在 `old_finish` 左侧（全熟）**；
  - 原尾段 `B C D E` 往右挪 2 格后，只有末尾 `n = 2` 个（`D E`）冲过 `old_finish` 落入生肉区，前 2 个（`B C`）仍留在熟区。
  - 因此动作顺序极其清晰：① `D E` 用 `uninitialized_copy` 搬进生肉区 → ② `B C` 用 `copy_backward` 在熟区倒序右移 → ③ `n` 个 `x_copy` 用 `fill` 全部赋值写入熟区！
- **情形 2（`elems_after <= n`，例：`elems_after = 2, n = 4`）**：
  - `n` 个新元素本身就**横跨了 `old_finish` 分界线**：前 `elems_after = 2` 个落进熟区，多出来的 `n - elems_after = 2` 个直接溢出到生肉区；
  - 原尾段 `B C` 往右挪 4 格后，**整体全部落进生肉区**（紧接在溢出的新元素后面）！
  - 因此动作拆成三步：① 先用 `uninitialized_fill_n` 把溢出的 `n - elems_after` 个 `x_copy` 构造进生肉区 → ② 再用 `uninitialized_copy` 把整个原尾段 `B C` 构造搬到末尾生肉区 → ③ 最后用 `fill` 把前 `elems_after` 个 `x_copy` 赋值覆盖熟区 `[pos, old_finish)`！

> [!IMPORTANT]
> **极其老辣的异常安全细节：为什么每次 `uninitialized_*` 之后立刻更新 `finish`？**
> 细看情形 2 的代码：作者不是等三步全干完才统一写 `finish += n`，而是**每做完一次 `uninitialized_*` 就立刻推进一次 `finish`**！
> 原因在于：
>
> - 如果 `uninitialized_fill_n` 自己中途抛异常，它内部会自行回滚，此时 `finish` 还没加，容器状态依然完好；
> - 一旦 `uninitialized_fill_n` 成功，生肉区里就多了 `n - elems_after` 个**活对象**！立刻推进 `finish` 后，哪怕紧接着的 `uninitialized_copy` 或 `fill` 抛出异常，将来 `~vector()` 也能把这些新构造出来的对象全部正确析构掉，**绝不泄漏资源**（维持了基本的异常安全与容器不变量）。

### 2. 扩容分支（大分支 B）的新容量公式为什么变了？

对比 `insert_aux` 与批量 `insert` 的扩容公式：

- 单元素 `insert_aux`：`len = old_size != 0 ? 2 * old_size : 1;`
- 批量 `insert(pos, n, x)`：**`len = old_size + max(old_size, n);`**

道理一目了然：如果当前 `old_size = 4`，你一口气插入 `n = 100` 个元素，按 2 倍算出的 `8` 连新元素都装不下！写成 `old_size + max(old_size, n)` 一石二鸟：

- 当 `n <= old_size` 时，容量至少翻倍（`2 * old_size`），保住摊还 $O(1)$；
- 当 `n > old_size` 时，容量恰好扩展到 `old_size + n`，一步到位装下全部元素，绝不二次扩容。

### 3. 区间插入 `range_insert` 的同构设计

`stl_vector.h` 末尾 150 行的 `range_insert`（以及非成员模板降级版 `insert(pos, const_iterator, const_iterator)`）几乎是 `insert(pos, n, x)` 的镜像版本：

- **`input_iterator_tag`（单遍流）**：不知道总长度 `n`，只能循环调用单元素插入：
  ```cpp
  for ( ; first != last; ++first) {
    pos = insert(pos, *first); // 必须接住返回值！一旦扩容旧 pos 就失效了
    ++pos;                     // 移到刚插元素的下一位，保持原顺序
  }
  ```
- **`forward_iterator_tag`（多遍区间）**：先 `distance(first, last, n)` 算出总长 `n`，逻辑与 `insert(pos, n, x)` 完全对称——唯一的变化是在 `elems_after <= n` 时，需要用 `ForwardIterator mid = first; advance(mid, elems_after);` 把待插入的源区间一分为二：后半段 `[mid, last)` 用 `uninitialized_copy` 构造到生肉区，前半段 `[first, mid)` 用 `copy` 赋值到熟区！

---

## 六、删除、缩放与零拷贝交换：极致的内部复用

相比插入操作，删除与容量调整的代码干净得像诗一样，几乎全都复用已有的内部原语：

```cpp title="stl_vector.h — 删除、缩放、预留与交换"
void pop_back() {
  --finish;
  destroy(finish); // 只析构尾对象，绝不释放底层内存
}

iterator erase(iterator position) {
  if (position + 1 != end())
    copy(position + 1, finish, position); // 后续元素整体左移 1 格（向左重叠，用正向 copy！）
  --finish;
  destroy(finish);                        // 析构尾部多出来的副本
  return position;                        // 原位置现在正好住着下一个元素
}

iterator erase(iterator first, iterator last) {
  iterator i = copy(last, finish, first); // 把 [last, finish) 左移覆写到 first 处，返回新尾 i
  destroy(i, finish);                     // 析构尾部腾出来的旧对象区间 [i, finish)
  finish = finish - (last - first);
  return first;
}

void clear() { erase(begin(), end()); }   // size 归 0，capacity 纹丝不动！

void resize(size_type new_size, const T& x) {
  if (new_size < size())
    erase(begin() + new_size, end());     // 变短：拆掉尾部元素（不缩容）
  else
    insert(end(), new_size - size(), x);  // 变长：尾部批量补构 x
}

void reserve(size_type n) {
  if (capacity() < n) {                   // 只增不减！
    const size_type old_size = size();
    iterator tmp = allocate_and_copy(n, start, finish); // 先在新块成功搬家（强异常安全）
    destroy(start, finish);
    deallocate();
    start = tmp;
    finish = tmp + old_size;
    end_of_storage = start + n;
  }
}

void swap(vector<T, Alloc>& x) {          // O(1) 零元素拷贝、绝不抛异常！
  __STD::swap(start, x.start);
  __STD::swap(finish, x.finish);
  __STD::swap(end_of_storage, x.end_of_storage);
}
```

几个顺手就能记牢的亮点：

- **`erase` 为什么用正向 `copy` 而 `insert` 用反向 `copy_backward`？** 因为删除是**向左重叠搬移**（目标在源左侧），从左往右读正好不会覆盖尚未读取的数据；插入是向右重叠搬移，必须从右往左搬。
- **`clear()` 的真相**：它直接写成 `erase(begin(), end())`——`copy(end(), finish, begin())` 是 0 元素空转，返回 `begin()`，接着 `destroy(begin(), finish)` 对 POD 类型直接编译成 0 条指令，最后 `finish` 退回 `start`。整个过程 **绝对不会调用 `deallocate()`，容量 `capacity()` 保持原样**！
- **非成员比较运算符**：
  - `operator==` 先比 `x.size() == y.size()`（$O(1)$ 快速剪枝），长度相等再调 `equal` 逐元素比较；
  - `operator<` 直接委托给 `lexicographical_compare` 做字典序比较；
  - 其余 `!=`、`>`、`<=`、`>=` 在 SGI STL 中由 `stl_relops.h` 自动基于 `==` 与 `<` 推导生成。

---

## 七、深度追问与源码“隐秘角落”：连 1996 年原版的暗坑也一并挖出

延续本专栏的传统，读完主线还不算完——我们再深挖 4 个极易被忽略的底层细节与历史真坑。

### 追问 1：你发现 `stl_vector.h` 里一处真实的内存泄漏 Bug 了吗？

把目光拉回第 108 行，仔细盯住成员模板区间构造函数及其 `input_iterator_tag` 分支：

```cpp title="stl_vector.h — 1996 原版中一处真实的异常泄漏隐患"
template <class InputIterator>
vector(InputIterator first, InputIterator last) :
  start(0), finish(0), end_of_storage(0)
{
  range_initialize(first, last, iterator_category(first)); // [!code highlight]
}

template <class InputIterator>
void range_initialize(InputIterator first, InputIterator last,
                      input_iterator_tag) {
  for ( ; first != last; ++first)
    push_back(*first); // [!code highlight] 如果第 5 次 push_back 抛异常会怎样？
}
```

> [!WARNING]
> **源码勘误：当 `InputIterator` 构造中途抛异常时，前几次 `push_back` 的元素与堆内存会全部泄漏！**
> 根据 C++ 对象生命周期铁律：**只有构造函数完整执行完毕的对象，退出作用域时才会调用其析构函数 `~vector()`**。
>
> - 对比 `forward_iterator_tag` 分支：它调用的是 `allocate_and_copy`，内部自带 `__STL_TRY` + `__STL_UNWIND` 兜底，抛异常时能自己把新内存还干净；
> - 但在 `input_iterator_tag` 分支里，前 4 次 `push_back` 已经把 `start`、`finish`、`end_of_storage` 填上了真实堆内存和活对象；如果第 5 次 `*first` 拷贝构造或扩容分配抛了异常，**`~vector()` 根本不会被调用**，前 4 个对象和堆缓冲区直接永久泄漏！
>
> **现代标准库是怎么修掉这个坑的？**
> 在 GCC `libstdc++` 中，`vector` 引入了一个专门的 RAII 基类 **`_Vector_base`** 来持有三根指针。由于基类构造函数在进入派生类 `vector` 构造体之前已经**完整执行完毕**，一旦 `vector` 构造体中途抛异常，C++ 栈展开机制就会自动调用 `~_Vector_base()` 释放内存（配合构造体内的 `try/catch` 析构已建元素），彻底根治构造函数泄漏！

### 追问 2：为什么 `insert(pos, n, x)` 的原地分支要先备份 `T x_copy = x;`，而扩容分支却没有？

翻回第五章的代码对比一下：

- **原地分支（大分支 A）**：`T x_copy = x;` 必须写！因为 `copy_backward` 和 `fill` 会直接在原缓冲区上改写内存，如果 `x` 是容器自身元素的引用，不备份就会被踩脏；
- **扩容分支（大分支 B）**：没有备份 `x_copy`，直接把 `x` 传给了 `uninitialized_fill_n(new_finish, n, x)`。为什么这里安全？因为扩容时写入的是**全新的内存块 `new_start`**，而旧缓冲区直到 `uninitialized_fill_n` 和两段 `uninitialized_copy` **全部完成后**才调用 `destroy(start, finish); deallocate();`——在整个新空间构造期间，原容器里的 `x` 纹丝不动、安全存活！

### 追问 3：为什么整份 `stl_vector.h` 里找不到 `at()`、`assign()`、`data()` 和 `vector<bool>`？

- **年代原因**：手头这份源码是 **1996—1997 年的 SGI STL 3.0**（C++98 最终定稿之前）：
  - 带越界检查的 `at()` 与覆盖赋值 `assign()` 在稍晚的 SGI STL 3.3 / C++98 正式版中才补齐；
  - `data()`、`shrink_to_fit()`、`emplace()`、`emplace_back()`、移动构造/赋值、初始化列表构造都是 **C++11** 之后的新成员；
- **`vector<bool>` 的去向**：正如开篇 `<vector>` 头文件展示的，SGI STL 把按 bit 压缩存储的特化实现（通过代理对象 `__bit_reference` 读写单个比特位）独立放进了同目录下的 **`stl_bvector.h`**，并未混在 `stl_vector.h` 中。

### 追问 4：跨越 30 年的演进 —— 现代 C++ 扩容为什么死磕 `noexcept`？

1996 年的 `stl_vector.h` 在扩容时，老老实实调用 `uninitialized_copy` 把旧元素**逐个拷贝**到新缓冲区。

到了 C++11，有了右值引用和移动语义（参考 [C++ 万能引用与完美转发](/blog/posts/cpp-universal-references-and-perfect-forwarding/)），按理说扩容搬家时直接把旧元素**移动（move）**到新空间，性能应该原地起飞才对（比如 `vector<string>` 搬家只拷指针，零堆内存分配）。

**但这里藏着一个与异常安全正面相撞的死结**：

- **拷贝搬家**不会破坏旧元素：搬到第 50 个失败了，只要销毁新块里前 49 个副本，旧数组依然 100% 完好（满足 `push_back` 的**强异常保证**）；
- **移动搬家**会掏空旧元素：如果第 50 个元素的移动构造函数抛出异常，旧数组里前 49 个元素已经被搬空了，你再也没法把旧数组还原成原样！

于是现代 `std::vector` 在扩容时引入了 **`std::move_if_noexcept`** 机制：

- 只有当元素类型 `T` 的移动构造函数显式标记了 **`noexcept`**（或者 `T` 根本不可拷贝）时，`vector` 扩容才敢放心走移动构造；
- 否则，`vector` 会默默退回**拷贝构造**以守住强异常安全！

> [!CAUTION]
> **给实战 C++ 开发者的黄金忠告**：当你自己手写包含堆资源的类、并且打算把它放进 `std::vector` 时，**务必给移动构造函数和移动赋值运算符加上 `noexcept`**！漏写一个关键字，你的 `vector` 扩容性能就会静悄悄退化回 1996 年的全量深拷贝！

最后，把 1996 年的 SGI STL `stl_vector.h` 与现代 C++11–C++20 标准库（如 GCC `libstdc++`）放在一张表里横向对比，三十年演进一目了然：

| 机制维度         | SGI STL 3.0（1996—1997）                                | 现代 C++（C++11 ~ C++20）                                                    |
| :--------------- | :------------------------------------------------------ | :--------------------------------------------------------------------------- |
| **底层内存模型** | 三根指针 `start` / `finish` / `end_of_storage`（24B）   | 依然是三根指针（外加有状态 allocator 的 EBO 空基类优化，默认仍是 24B）       |
| **迭代器类型**   | 直接 `typedef T* iterator;`                             | 通常封装一层 `__normal_iterator<T*, vector>`（防误写 `v.begin() = nullptr`） |
| **配置器模型**   | 无状态 `simple_alloc<T, alloc>`（静态函数，零实例存储） | 支持有状态 `Allocator` + `std::allocator_traits` + POCMA/POCCA 传播策略      |
| **构造异常防护** | `input_iterator_tag` 构造存在异常泄漏隐患               | 引入 RAII 基类 `_Vector_base`，彻底杜绝构造函数内存泄漏                      |
| **扩容搬迁策略** | 统一 `uninitialized_copy` 深拷贝                        | `std::move_if_noexcept`：移动构造带 `noexcept` 时 $O(1)$ 零拷贝移动          |
| **防整型劫持**   | 手写 `int` / `long` 重载补丁（仍漏 `short`）            | SFINAE（`std::enable_if`） / C++20 Concepts（`std::input_iterator`）彻底根治 |
| **原地构造**     | 仅 `push_back(const T&)` / `insert(pos, const T&)`      | 新增可变参数 `emplace_back` / `emplace`（完美转发原地构造）                  |
| **编译期求值**   | 仅运行时可用                                            | **C++20 起 `std::vector` 全面支持 `constexpr`**，可在编译期动态扩容！        |

---

## 小结

到此为止，《SGI STL 源码剖析》前三篇已经完成了一条完整的自底向上闭环：

1. `#01 stl_construct.h` 用 Placement New 与 `__type_traits` 解决了**对象生命控制与编译期零开销析构**；
2. `#02 stl_alloc.h` 用双层空间配置器与 16 条自由链表解决了**底层字节的高效批发与复用**；
3. `#03 stl_vector.h` 把这两者优雅地粘合在一起：仅靠三根原生指针，严格守住**“已构造区用赋值、未初始化区用构造”**的分界铁律，以区区 500 余行代码就实现了随机访问 $O(1)$、尾插摊还 $O(1)$、防自引用保护以及分层异常回滚的工业级动态数组。

读透 `stl_vector.h` 之后，后面再看 `stl_list.h`（节点式双向循环链表）和 `stl_deque.h`（中控器分段连续数组），你会发现所有复杂容器不过都是在“空间配置 + 构造析构 + 迭代器标签分派 + 异常回滚”这几把相同的积木上做组合变化。
