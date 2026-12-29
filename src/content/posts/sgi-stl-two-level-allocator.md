---
author: Dwe1l0nthepast
pubDatetime: 2026-12-29T08:50:00Z
title: "SGI STL 源码剖析 #02：stl_alloc.h —— 双层空间配置器、16 条自由链表与内存池全解"
featured: false
draft: false
tags:
  - C++
  - STL
  - 源码剖析
  - 内存管理
  - 内存池
  - 计算机底层
series:
  name: SGI STL 源码剖析
  order: 2
description: 《SGI STL 源码剖析》专栏第 2 篇！零基础也能读懂的 500 行 stl_alloc.h 逐层拆解：先教你一键剥离 1996 年上古编译器与多线程兼容宏，再全景剖析第一级配置器（malloc + 仿 new_handler OOM 自救循环）、simple_alloc 与 debug_alloc 包装层、第二级配置器的 16 条自由链表与 union obj 零开销嵌入式指针，用「货架-后仓-工厂」模型与四步真实字节推演讲透 refill() 与 chunk_alloc()，最后点评全局锁与内存只借不还等时代局限及向 tcmalloc/jemalloc 的现代演进。
---

上一篇 [SGI STL 源码剖析 #01：stl_construct.h](/blog/posts/sgi-stl-construct-and-destroy/) 讲清了 SGI STL 如何把**对象的构造与析构**从 `new` / `delete` 中独立出来。今天我们进入整个空间配置器最硬核、也让最多初学者第一次点开源码就彻底懵掉的 500 行文件——**`stl_alloc.h`**。

很多读者第一次打开 `stl_alloc.h` 都会被吓退：满屏的 `#ifdef __SUNPRO_CC`、`__VOLATILE`、套娃函数指针 `static void (* set_malloc_handler(void (*f)()))()`、位运算 `((bytes) + 7) & ~7`，还有相互递归调用的 `refill()` 和 `chunk_alloc()`。

别怕！本文先帮你把这层“吓人的兼容外壳”一把剥掉，然后用**架构图 + 生活类比 + 四步手算数字追踪**，把每一行核心逻辑彻底揉碎讲透。

## Table of contents

---

## 一、设计动机：为什么不直接全部用 `malloc` / `free`？

在 STL 中，像 `std::list`、`std::set`、`std::map` 这类基于节点的容器，每插入一个元素就要向堆申请一块极小的内存（比如 8 字节、16 字节、32 字节）。如果每次都直接调用 C 标准库的 `malloc` / `free`，会面临两个致命痛点：

1. **性能开销大**：频繁调用 `malloc` 意味着频繁进入堆管理器的复杂空闲块查找逻辑（甚至触发系统调用与堆锁竞争）。
2. **空间浪费严重（外部碎片 + Cookie 元数据开销）**：`malloc` 每分配一块内存，通常都会在用户数据前面额外附带一段头部元数据（Cookie，记录块大小、状态位等，常见 8~16 字节）。如果你只申请一个 8 字节的小节点，管理头占用的空间甚至比你的有效数据还要大！

为此，SGI STL 设计了一套经典的 **双层空间配置器（Two-Level Allocator）**：

- **大于 128 字节（大块内存）** → 交给 **第一级配置器** `__malloc_alloc_template`，老老实实走系统 `malloc` / `realloc` / `free`，并附带 OOM（内存耗尽）回调自救机制；
- **小于等于 128 字节（小块内存）** → 交给 **第二级配置器** `__default_alloc_template`，自己向系统一次性批发大块内存存进**内存池**，再切分成 **16 条固定规格（8, 16, 24, ..., 128 字节）的自由链表**，实现 $O(1)$ 极速分配与零头部开销复用！

![SGI STL 双层空间配置器全景架构与 union obj 嵌入式链表](../../assets/images/sgi-stl-allocator/two-level-allocator-architecture.svg)

---

## 二、阅读降噪指南：先剥掉开头 110 行“吓人”的兼容宏

这份源码写于 1996—1997 年，当时 C++98 标准尚未落地，各家编译器和操作系统各自为政（关于 C/C++ 预处理宏的底层规则，可参考站内文章 [C 语言宏编程完全指南](/blog/posts/c-macros-explained/)）。**第一次读源码时，前 110 行条件编译你完全可以一键跳过，只需记住它们做了这四件“翻译”工作**：

| 源码中的宏                                        | 真实含义（为什么这么写）                                                                                              | 阅读时的心智替换                                            |
| :------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------- |
| `__PRIVATE`                                       | SunPro 编译器存在访问权限 Bug，被迫在 `__SUNPRO_CC` 下展开成 `public`，其余平台是 `private`                           | 直接当成 `private`                                          |
| `__STL_STATIC_TEMPLATE_MEMBER_BUG`                | 早期 `g++ 2.7.2` 不支持模板类的静态成员变量，若触发则退回 `#define __USE_MALLOC` 放弃二级配置器                       | 忽略该分支即可                                              |
| `__THROW_BAD_ALLOC`                               | 内存彻底耗尽时的终止动作；默认未启用异常（`#if 0`），直接 `cerr << "out of memory" << endl; exit(1)`                  | 报错并终止进程                                              |
| `__NODE_ALLOCATOR_LOCK` / `UNLOCK` / `__VOLATILE` | 屏蔽 Linux POSIX Threads（`pthread_mutex`）、Win32（`CRITICAL_SECTION`）、SGI MIPS 自旋锁与单线程 `_NOTHREADS` 的差异 | 分别当成 **加锁**、**解锁** 和防寄存器过度缓存的 `volatile` |

把这些历史包袱剥掉后，500 行源码瞬间瘦身成 **4 个结构极其清晰的核心模块**。

---

## 三、第一级配置器：`__malloc_alloc_template`（大块内存 > 128B）

第一级配置器本身非常薄，直接封装 `malloc`、`realloc`、`free`，并在分配失败时转入自救逻辑：

```cpp title="stl_alloc.h — 第一级配置器核心片段"
template <int inst>
class __malloc_alloc_template {
private:
    static void *oom_malloc(size_t);
    static void *oom_realloc(void *, size_t);
    static void (* __malloc_alloc_oom_handler)();

public:
    static void * allocate(size_t n) {
        void *result = malloc(n);
        if (0 == result) result = oom_malloc(n);
        return result;
    }

    static void deallocate(void *p, size_t /* n */) {
        free(p);
    }

    static void * reallocate(void *p, size_t /* old_sz */, size_t new_sz) {
        void * result = realloc(p, new_sz);
        if (0 == result) result = oom_realloc(p, new_sz);
        return result;
    }

    static void (* set_malloc_handler(void (*f)()))() {
        void (* old)() = __malloc_alloc_oom_handler;
        __malloc_alloc_oom_handler = f;
        return(old);
    }
};

typedef __malloc_alloc_template<0> malloc_alloc;
```

### 1. 拆解最劝退的函数指针声明

很多读者卡死在下面这一行：

```cpp
static void (* set_malloc_handler(void (*f)()))()
```

这是典型的 C/C++ 函数指针嵌套写法。只要引入一个 `typedef`，瞬间就变成大白话：

```cpp
typedef void (*OomHandler)(); // OomHandler = 无参数、返回 void 的函数指针

static OomHandler __malloc_alloc_oom_handler;     // 全局保存的回调函数指针
static OomHandler set_malloc_handler(OomHandler f) { // 注册新回调，并返回旧回调
    OomHandler old = __malloc_alloc_oom_handler;
    __malloc_alloc_oom_handler = f;
    return old;
}
```

### 2. 为什么不用 `::operator new`，而要自己手搓 `oom_malloc`？

两个极其务实的工程原因：

1. C++ 的 `::operator new` **没有对应的 `realloc` 操作**，而容器扩容（如旧版缓冲调整）希望能直接调用 `realloc`；
2. 1996 年各家编译器对标准 `std::set_new_handler` 的支持残缺不全，SGI 索性用 `malloc` 自己仿照了一套 `new_handler` 机制：

```cpp
template <int inst>
void * __malloc_alloc_template<inst>::oom_malloc(size_t n) {
    void (* my_malloc_handler)();
    void *result;

    for (;;) {
        my_malloc_handler = __malloc_alloc_oom_handler;
        if (0 == my_malloc_handler) { __THROW_BAD_ALLOC; } // 没设补救函数，直接崩溃退出
        (*my_malloc_handler)();                            // 调用用户的应急清理函数（期待腾出内存）
        result = malloc(n);                                // 再次尝试申请
        if (result) return(result);                        // 申请成功则返回，否则继续循环
    }
}
```

> [!NOTE]
> **模板参数 `template <int inst>` 有什么用？**
> 它在类体中**根本没有被使用**，纯粹是为了留出扩展位——不同整型实参（如 `<0>` 与 `<1>`）会实例化出**两个独立的类型**，各自拥有独立的静态变量 `__malloc_alloc_oom_handler`。日常默认使用的是 `typedef __malloc_alloc_template<0> malloc_alloc;`。

---

## 四、两个外层适配器：`simple_alloc` 与 `debug_alloc`

在真正进入第二级配置器之前，源码中间夹了两个非常短小、但分工明确的包装类。

### 1. `simple_alloc<T, Alloc>`：按“元素个数”对接 STL 容器

底层的 `malloc_alloc` 和二级配置器都是按**字节（bytes）**工作、返回 `void*`；而 `vector<int>` 等容器希望按**元素个数**申请、直接拿到 `T*`。`simple_alloc` 就是全静态函数、零成员变量的薄封装层，顺便拦截 `n == 0` 的空申请：

```cpp
template<class T, class Alloc>
class simple_alloc {
public:
    static T *allocate(size_t n)
        { return 0 == n ? 0 : (T*) Alloc::allocate(n * sizeof(T)); }
    static T *allocate(void)
        { return (T*) Alloc::allocate(sizeof(T)); }
    static void deallocate(T *p, size_t n)
        { if (0 != n) Alloc::deallocate(p, n * sizeof(T)); }
    static void deallocate(T *p)
        { Alloc::deallocate(p, sizeof(T)); }
};
```

SGI STL 中所有容器内部真正调用的接口，全部都是这层 `simple_alloc`。

### 2. `debug_alloc<Alloc>`：专治“释放时传错字节数”的防呆利器

第二级配置器有一个**致命前提**：调用 `deallocate(p, n)` 归还内存时，你传进去的 `n` **必须与当初 `allocate(n)` 的大小完全一致**！一旦传错（比如申请了 16 字节却按 64 字节归还），这块 16 字节内存会被塞进 64 字节自由链表，下一个人拿到后往后写 64 字节，瞬间踩穿相邻内存！

`debug_alloc` 就是用来在调试期当场抓现行的：

```cpp
template <class Alloc>
class debug_alloc {
private:
    enum {extra = 8}; // 多申请 8 字节头部：既能放下 size_t，又能保持 8 字节内存对齐
public:
    static void * allocate(size_t n) {
        char *result = (char *)Alloc::allocate(n + extra);
        *(size_t *)result = n;   // 在最前面 8 字节偷偷记下真实长度 n
        return result + extra;   // 把往后偏移 8 字节的地址交给用户
    }
    static void deallocate(void *p, size_t n) {
        char * real_p = (char *)p - extra; // 指针退回 8 字节
        assert(*(size_t *)real_p == n);    // 严厉核对大小有没有传错！
        Alloc::deallocate(real_p, n + extra);
    }
    // reallocate 同理：退回 8 字节校验 old_sz，重新分配后写回 new_sz
};
```

> [!TIP]
> 为什么 `extra` 取 `8` 而不是 `sizeof(size_t)`？源码注释写得很清楚：**`this must be large enough to preserve alignment`**。如果只多偏移 4 字节，用户拿到的地址在 64 位或双精度浮点场景下就会破坏 8 字节自然对齐（关于内存对齐对 CPU 总线读写的影响，可参阅 [从 CPU 总线到内存对齐](/blog/posts/from-cpu-bus-to-memory-alignment/)）。

---

## 五、第二级配置器：`__default_alloc_template`（全篇灵魂！）

当没有定义 `__USE_MALLOC` 宏时，默认的 `alloc` 就是第二级配置器 `__default_alloc_template<__NODE_ALLOCATOR_THREADS, 0>`。

### 1. 三个核心常数与两个巧妙的算术/位运算函数

```cpp
enum {__ALIGN = 8};                        // 小块内存向上对齐的粒度：8 字节
enum {__MAX_BYTES = 128};                  // 小块内存上限：128 字节
enum {__NFREELISTS = __MAX_BYTES/__ALIGN}; // 自由链表条数：128 / 8 = 16 条
```

> 源码注释里特地吐槽了一句：`Really we should use static const int x = N instead of enum { x = N }, but few compilers accept the former.`——这就是经典的 **enum hack**，用来兼容不支持类内静态整型常量初始化的老编译器。

紧接着是两个高频工具函数：

- **`ROUND_UP(size_t bytes)` —— 向上取整到 8 的倍数**：

  ```cpp
  static size_t ROUND_UP(size_t bytes) {
      return (((bytes) + __ALIGN - 1) & ~(__ALIGN - 1));
  }
  ```

  拆开看非常直观：`__ALIGN - 1` 就是 `7`（二进制 `0000 0111`），按位取反 `~7` 得到 `...1111 1000`（最低 3 位清零）。先把 `bytes` 加上 `7`，再把最低 3 位抹掉，就精确完成了向上 8 字节对齐：
  - `ROUND_UP(1)` = `(1 + 7) & ~7` = `8 & ~7` = **`8`**
  - `ROUND_UP(8)` = `(8 + 7) & ~7` = `15 & ~7` = **`8`**
  - `ROUND_UP(9)` = `(9 + 7) & ~7` = `16 & ~7` = **`16`**

- **`FREELIST_INDEX(size_t bytes)` —— 计算对应的链表下标（`0 ~ 15`）**：
  ```cpp
  static size_t FREELIST_INDEX(size_t bytes) {
      return (((bytes) + __ALIGN - 1) / __ALIGN - 1);
  }
  ```
  - `1 ~ 8` 字节 → 下标 `0`（管理 8B 块）
  - `9 ~ 16` 字节 → 下标 `1`（管理 16B 块）
  - ……
  - `121 ~ 128` 字节 → 下标 `15`（管理 128B 块）

### 2. 全篇最惊艳的技巧：`union obj` 嵌入式指针（0 字节额外开销！）

如果我们要把空闲内存块串成单链表，最直觉的写法是给每个节点加一个 `next` 指针。但那样每块内存又要多花 4~8 字节管理开销，岂不是白折腾了？

SGI STL 用了一个只有 4 行的 `union` 彻底消灭了管理开销：

```cpp
union obj {
    union obj * free_list_link; // 状态 ① 空闲时：把前 4/8 字节当作指向下一块的指针
    char client_data[1];        // 状态 ② 已分配时：整块内存给用户存放业务数据
};
```

**`union` 的所有成员共享同一块起始地址**：

- 当一块 16 字节的内存**闲着挂在 `free_list[1]` 上**时，里面原本就是无意义的废弃数据，配置器顺手借用它的前 4 或 8 字节存放 `free_list_link`，指向下一块空闲的 16 字节块；
- 一旦这块内存**被 `allocate` 分配给用户**，它就脱离了自由链表，不再需要 `next` 指针——用户可以放心地从首字节开始覆写自己的业务数据；
- 等用户调用 **`deallocate` 归还**时，对象已经析构了，数据不要了，配置器再次把它的前 4/8 字节强转回 `obj*`，写上 `free_list_link` 头插回自由链表！

一物两用，**真正做到了 0 字节额外链表开销**（这也是 `__ALIGN` 最小不能小于指针大小、设为 8 字节的重要原因）。

### 3. RAII 自动锁：`class lock`

```cpp
class lock {
public:
    lock()  { __NODE_ALLOCATOR_LOCK; }
    ~lock() { __NODE_ALLOCATOR_UNLOCK; }
};
```

在 `allocate` 和 `deallocate` 函数中，只需定义局部变量 `lock lock_instance;`：构造时抢锁，不管函数是通过 `return` 正常退出还是内部抛异常栈展开离开，析构函数都会自动解锁，避免死锁。

### 4. 三大主操作：`allocate`、`deallocate` 与 `reallocate`

- **`allocate(size_t n)`**（快路径仅需几条指令，$O(1)$）：
  1. 若 `n > 128`，直接转交第一级 `malloc_alloc::allocate(n)`；
  2. 否则定位到槽位 `my_free_list = free_list + FREELIST_INDEX(n)` 并加锁；
  3. 取表头 `result = *my_free_list`：
     - 若链表为空（`result == 0`），说明没库存了，调用 `refill(ROUND_UP(n))` 补货并返回；
     - 若链表有货，经典的**链表头删**：`*my_free_list = result->free_list_link; return result;`。

- **`deallocate(void *p, size_t n)`**（同样 $O(1)$）：
  1. 若 `n > 128`，转交第一级 `malloc_alloc::deallocate(p, n)`（真正调用 `free`）；
  2. 否则定位到对应自由链表，加锁，执行**链表头插**：
     ```cpp
     q->free_list_link = *my_free_list;
     *my_free_list = q;
     ```

  > [!WARNING]
  > **务必牢记一个重要事实**：二级配置器释放的小块内存，只是插回自由链表留给下次复用，**永远不会 `free` 还给操作系统**，直到整个进程退出由 OS 回收！

- **`reallocate(void *p, size_t old_sz, size_t new_sz)`**：
  1. 若 `old_sz > 128 && new_sz > 128`，直接交给系统 `realloc(p, new_sz)`；
  2. **极速捷径**：若 `ROUND_UP(old_sz) == ROUND_UP(new_sz)`（比如从 10 字节扩到 12 字节，实际都在 16 字节档位里），**零拷贝、直接原样返回 `p`**！
  3. 否则：新 `allocate(new_sz)` → `memcpy` 拷贝 `min(old_sz, new_sz)` 字节 → `deallocate(p, old_sz)` 归还旧块。

---

## 六、内存池心脏：`refill()` 与 `chunk_alloc()` 双人舞

这是整份代码最难读懂、但也最值得拍案叫绝的部分。为了彻底秒懂，我们先建立一个生活化映射：

- **`free_list[16]`（16 条自由链表）** = 商店的 16 个 **零售货架**（切好的一块块现成商品）；
- **`[start_free, end_free)`（内存池）** = 商店的 **后仓整匹布料**（一整段连续、尚未切割的原始内存），`heap_size` 记录历史累计从工厂进了多少货；
- **系统 `malloc`** = **上游工厂**。

![chunk_alloc 四分支决策与四步数值演进图解](../../assets/images/sgi-stl-allocator/chunk-alloc-and-refill-flow.svg)

### 1. `refill(size_t n)`：零售货架补货员

当大小为 `n`（已经 8 字节对齐）的货架空了，`allocate` 会调用 `refill(n)`：

```cpp title="stl_alloc.h — refill 核心逻辑"
template <bool threads, int inst>
void* __default_alloc_template<threads, inst>::refill(size_t n) {
    int nobjs = 20;                           // 默认想一次向后仓要 20 块
    char * chunk = chunk_alloc(n, nobjs);     // 注意：nobjs 是引用传参，可能被改小！
    obj * __VOLATILE * my_free_list;
    obj * result;
    obj * current_obj, * next_obj;
    int i;

    if (1 == nobjs) return(chunk);            // 如果后仓只够切 1 块，直接交给顾客，不必挂货架
    my_free_list = free_list + FREELIST_INDEX(n);

    // 拿到多块：第 0 块返回给顾客，剩下 nobjs - 1 块切开串成单链表挂上货架
    result = (obj *)chunk;
    *my_free_list = next_obj = (obj *)(chunk + n);
    for (i = 1; ; i++) {
        current_obj = next_obj;
        next_obj = (obj *)((char *)next_obj + n);
        if (nobjs - 1 == i) {
            current_obj->free_list_link = 0;  // 最后一个节点 next 置空
            break;
        } else {
            current_obj->free_list_link = next_obj;
        }
    }
    return(result);
}
```

这里唯一的指针细节是 `for` 循环的次数：假设拿到 `nobjs = 20` 块（编号 `0 ~ 19`）：

- 第 `0` 块（`chunk`）留作 `result` 返回给用户；
- 第 `1` 块（`chunk + n`）设为链表头 `*my_free_list`；
- 循环 `i` 从 `1` 走到 `19`（`nobjs - 1`），依次把第 `1 → 2 → ... → 19` 块按步长 `n` 字节串起来，当 `i == 19` 时把第 `19` 块的 `free_list_link` 置 `0` 跳出。严丝合缝！

### 2. `chunk_alloc(size_t size, int& nobjs)`：后仓管理员的四种调度策略

后仓当前余量为 `bytes_left = end_free - start_free`，本次想切 `total_bytes = size * nobjs`：

#### 情况 ①：后仓库存充足（`bytes_left >= total_bytes`）

最理想的情况！直接从 `start_free` 划走 `total_bytes` 字节，把 `start_free` 往后推 `total_bytes`，直接返回。**零 `malloc`**。

#### 情况 ②：不够 20 块，但至少够 1 块（`bytes_left >= size`）

有多少给多少！直接修改**引用参数** `nobjs = bytes_left / size`（比如只够 10 块就改成 10），划走 `size * nobjs` 返回。**依然零 `malloc`**！

#### 情况 ③：后仓连 1 块都切不出（`bytes_left < size`）—— 找工厂进货！

这里连续做了三件极其精明的事：

1. **边角料零浪费回收**：

   ```cpp
   if (bytes_left > 0) {
       obj * __VOLATILE * my_free_list = free_list + FREELIST_INDEX(bytes_left);
       ((obj *)start_free)->free_list_link = *my_free_list;
       *my_free_list = (obj *)start_free;
   }
   ```

   **为什么 `bytes_left` 一定能严丝合缝地塞进某条自由链表？**
   因为每次从系统批发的字节数都是 8 的倍数，每次切出去的块也是 8 的倍数，所以剩下的 `bytes_left` **在数学上必然也是 8 的倍数，且严格小于 `size <= 128`**！比如要切 48B 时后仓只剩 16B，直接把这 16B 头插进 `free_list[1]`（16B 链表），连一个字节都不会浪费！

2. **极具远见的进货公式**：

   ```cpp
   size_t bytes_to_get = 2 * total_bytes + ROUND_UP(heap_size >> 4);
   ```
   - **`2 * total_bytes`**：故意批发两倍的量！一半马上交给本次 `refill`（20 块），**另一半留在后仓内存池**，下次其他规格缺货时就能直接命中情况 ① 或 ②，免去一次 `malloc`；
   - **`ROUND_UP(heap_size >> 4)`**：`heap_size >> 4` 即历史累计进货量的 $\frac{1}{16}$。随着程序运行越来越久、申请量越来越大，每次批发的附加缓冲量也会随之增大，进一步摊薄后续系统调用的频率。

3. **递归自举**：
   `malloc(bytes_to_get)` 成功后，更新 `heap_size += bytes_to_get` 与 `end_free = start_free + bytes_to_get`，然后**递归调用自己** `return chunk_alloc(size, nobjs);`——此时后仓已经满血，递归进去必定一击命中情况 ①！

#### 情况 ④：`malloc` 居然也返回 `0`（系统彻底没内存了！）

面对山穷水尽的绝境，`chunk_alloc` 展开了两步教科书级的极限自救：

```cpp
for (i = size; i <= __MAX_BYTES; i += __ALIGN) {
    my_free_list = free_list + FREELIST_INDEX(i);
    p = *my_free_list;
    if (0 != p) {
        *my_free_list = p->free_list_link;
        start_free = (char *)p;
        end_free = start_free + i;
        return(chunk_alloc(size, nobjs)); // 拆大补小，剩的零头下次还会回收！
    }
}
end_free = 0; // [!code highlight]
start_free = (char *)malloc_alloc::allocate(bytes_to_get);
```

1. **向更大规格的货架“借粮”**：从当前 `size` 一路往 `128` 字节扫描，只要发现某条更大的自由链表上还有闲置块 `p`，就摘下一块放进后仓内存池 `[start_free, end_free)`，再递归调用自己切分（切完若还有零头，之后还会自动被情况 ③ 回收进对应小链表！）。
   - _为什么不向更小的链表借？_ 源码注释解释得很精辟：小块地址零散不连续，拼不出一块大内存，而且在多进程环境下拆东墙补西墙容易引发灾难。
2. **孤注一掷求助第一级配置器**：如果所有大货架也全空了，就调用 `malloc_alloc::allocate(bytes_to_get)`，触发第一级的 OOM handler 回调函数试试能不能挤出内存。

> [!CAUTION]
> **千万别漏看那行不起眼的 `end_free = 0;`！**
> 为什么在调用 `malloc_alloc::allocate` 之前，必须手动把 `end_free` 清零？
> 因为刚才 `malloc` 失败已经把 `start_free` 赋成了 `0`，而 `end_free` 还停留在上次的高地址。如果 `malloc_alloc::allocate` 抛出 `bad_alloc` 异常并被外层 `catch` 住，下一次再调用 `chunk_alloc` 时，计算 `bytes_left = end_free - start_free`（即 `旧高地址 - 0`）会得出一个**天文数字般的假余量**，配置器会误以为内存池还有几个 G，接着从 `0x0` 空指针开始切内存，当场段错误崩溃！这一行 `end_free = 0;` 是极老练的异常安全防御。

---

## 七、手算演练：用真实数字走一遍四步状态变化

光看代码容易晕，我们从**冷启动**（`start_free = 0`、`end_free = 0`、`heap_size = 0`、16 条链表全空）开始，亲手算 4 次申请，对照上面第二张图的下半部分，立刻豁然开朗：

| 步骤       | 用户请求                           | 对齐规格 & 槽位         | 命中路径                   | 发生了什么（精确字节账）                                                                                                                          | 结束后状态                                                       |
| :--------- | :--------------------------------- | :---------------------- | :------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------- |
| **Step 1** | `allocate(30)`                     | `32B`<br>`free_list[3]` | 情况 ③<br>（冷启动进货）   | `total = 32×20 = 640B`；向系统 `malloc(2×640 + 0) = 1280B`；前 `640B` 拆成 20 块：**1 块给用户 + 19 块挂 `free_list[3]`**                         | 后仓剩 **`640B`**<br>`heap_size = 1280`                          |
| **Step 2** | `allocate(28)`                     | `32B`<br>`free_list[3]` | 链表快路径<br>（直接命中） | `free_list[3]` 有 19 块库存，直接 $O(1)$ 弹出表头 1 块返回给用户，**零 `malloc`、不动后仓**                                                       | `free_list[3]` 剩 18 块<br>后仓仍 **`640B`**                     |
| **Step 3** | `allocate(60)`                     | `64B`<br>`free_list[7]` | 情况 ②<br>（够 1~19 块）   | 想要 `64×20 = 1280B`，但后仓剩 `640B`；`nobjs` 被改写为 `640 / 64 = 10`：**1 块给用户 + 9 块挂 `free_list[7]`**，**依然零 `malloc`！**            | 后仓归 **`0B`**<br>`heap_size = 1280`                            |
| **Step 4** | _假设此刻后仓剩 `16B`，请求 `48B`_ | `48B`<br>`free_list[5]` | 情况 ③<br>（边角料回收）   | `16B < 48B`，先将 `16B` 边角料头插进 `free_list[1]`（零浪费）；再计算进货量 `2×(48×20) + ROUND_UP(1280>>4) = 1920 + 80 = 2000B` 并 `malloc(2000)` | `free_list[1]` +1 块<br>后仓剩 **`1040B`**<br>`heap_size = 3280` |

跑完这四步你会彻底明白：为什么短短一次 `malloc(1280)` 就能连着扛住后面几十次不同规格的小对象分配——**这就是二级缓存的威力**。

---

## 八、源码彩蛋：结尾那些“奇奇怪怪”的平台黑科技

读到 400 行以后，还有三段容易让人一头雾水的收尾代码，顺手一起揭秘：

1. **SGI MIPS 的自适应自旋锁（`__lock` / `__unlock`）**：
   - 先用硬件原子指令 `test_and_set` 抢锁；抢不到则空转自旋（宏 `__ALLOC_PAUSE` 故意连做 4 次无意义乘法 `junk *= junk` 来消耗 CPU 周期，降低总线争用）；
   - **自适应策略**：如果自旋期间成功抢到锁，说明是多核环境且对方很快释放，就把下次最大自旋上限调高到 `high_spin_max = 1000`；如果自旋超时还没抢到，说明大概率是单核或持锁线程被调度走了，立刻把上限降回 `low_spin_max = 30` 并调用 `nanosleep` 休眠让出 CPU；
   - 解锁时在 MIPS 3+ 架构插入 `asm("sync")` 内存屏障，防止临界区内的内存写入与释放锁操作发生指令重排。
2. **`free_list` 初始化手写 16 个 `0`**：
   ```cpp
   = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, };
   ```
   C++ 明明允许 `{0}` 其余自动补零，作者却老老实实敲了 16 个 0——注释无奈地解释：为了哄好 SunPro 4.1 编译器，否则它会给数组少分配空间。
3. **Win32 下的全局静态哑对象**：
   ```cpp
   static alloc __node_allocator_dummy_instance;
   ```
   Windows 的 `CRITICAL_SECTION` 无法像 Linux `pthread_mutex_t` 那样编译期静态初始化（`PTHREAD_MUTEX_INITIALIZER`），必须在运行时调用 `InitializeCriticalSection()`。作者在每个包含该头文件的编译单元里塞了一个静态对象，利用全局构造函数在 `main()` 执行和线程创建之前抢先把临界区初始化好。

---

## 九、历史评价与现代演进：为什么今天不再直接用它？

站在 1996 年的硬件背景（单核或双核、glibc 堆分配器性能粗糙）下，`stl_alloc.h` 是当之无愧的工程杰作。但到了现代多核高并发时代，它的三大历史局限逐渐暴露：

1. **内存只借不还（高水位锁定）**：
   二级配置器释放的小块内存永远留在自由链表里不归还 OS。如果一个长驻服务在某个高峰瞬间创建并销毁了 2 GB 的小链表节点，哪怕业务早已清空，进程的常驻内存（RSS）依然死死占着 2 GB 下不来。
2. **全局大锁的并发噩梦**：
   整个进程所有线程、全部 16 条自由链表共用同一把全局锁 `__node_allocator_lock`。在今天的 32 核、64 核服务器上，多线程并发 `push_back` 或建节点会在这一把锁上堵得水泄不通。实际上，原作者当年就在注释里留下了极其诚实的预警：
   > `// This is dubious, since this is likely to be a high contention lock. Performance may not be adequate.`
3. **内部碎片**：
   因为按 8 字节向上对齐，申请 9 字节实际占 16 字节，最坏情况下存在近一半的内部空间闲置。

### 现代 C++ 与工业级内存池是如何接棒的？

- **STL 自身的回归**：从 GCC 3.4 起的 `libstdc++` 就已将默认的 `std::allocator` 退回为直接薄封装 `::operator new` / `::operator delete`（而把原 SGI 二级配置器作为可选扩展 `__gnu_cxx::__pool_alloc` 保留），**不再在标准库容器层重复造内存池，而是把职责交还给更专业的全局分配器**。
- **`tcmalloc` / `jemalloc` 的传承与进化**：今天大厂广泛使用的 Google `tcmalloc` 与 Meta `jemalloc`，底层依然完美继承了 SGI STL 的 **Size Class（分档自由链表）+ 嵌入式指针** 思想，但用三层架构彻底干掉了它的全部短板：
  1. **Thread-Local Cache（线程本地缓存）**：每个线程独享自己的小对象自由链表，绝大多数分配/释放**完全无锁**，彻底消灭全局锁争用；
  2. **Central Cache（中心缓存）**：只在线程本地缓存空或溢出时才按批量加细粒度分桶锁交互；
  3. **Page Heap（页堆）**：按 4KB/8KB 页粒度管理，空闲整页可通过 `madvise(MADV_DONTNEED)` 归还物理内存给操作系统，彻底告别“只借不还”！

读完这两篇源码剖析，再去看现代内存分配器，你会发现很多看似高深的新架构，其实都生长在 1996 年这几百行 SGI STL 源码埋下的种子之上。
