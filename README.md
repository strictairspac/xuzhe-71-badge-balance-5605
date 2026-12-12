# 衡扣工作室·徽章佩面平衡

衡扣工作室的三人制徽组装徽章试样。装配员测出面板、挂珠等部件的质量及所在位置，样品员观察成品在出样吊带上的偏摆；复核后由制模同事按推荐位印出背针定位点。

## 业务模块

1. 样品平衡图
2. 部件称量册
3. 背针位置试算
4. 定位交接

核心数据包括 徽章部件、佩戴质心、背针定位候选。

## 浏览器计算

以徽章左上角为坐标原点，质心为各部件质量矩除以总质量。假设背针可自由转动，质心相对支点的方向与竖直线差即为估算倾角。背针仅在距边安全带内的加工网格上定位，枚举网格选出距离原位最近且满足倾角、边距、支点在质心上方的方案。

预置方案和演示资料由 `src/domain/` 提供。记录、演算快照和交接凭证存入当前站点的浏览器存储。每次演算保存输入名称、参数和结果，已有签发记录可随结果导出 JSON。首次打开时装载样例，刷新时保留浏览器状态。

## 并发签发与本班取舍

定位交接页允许同一台电脑开两个页签同时签发。状态提交以站点存储里的最新数据为基准（读—改—写后立即回读，冲突时在最新状态上重放），不沿用各页签的内存快照，因此先签的那份不会被后签的覆盖；同一演算重复签发按幂等处理，不产生重复凭证，已定的孔也不会改换。其他页签的写入通过 `storage` 事件实时同步，重开页面同样能读到全部签发。

同枚样章只钻一个孔。相同试算方案、同一套部件输入、同一倾角上限下的合格针位归为一组：两份定位单签齐前都不能开孔；签齐后移动距离最小（夹具挪动最少）的针位标为「本班采用」，距离相同时取倾角绝对值更小者，其余针位标为「留样」。导出的凭证在原演算快照和签发说明之外，另附 `certificate` 段写明用途、两枚针位数据、取舍理由和开孔规则；不属于本班针位组的往班凭证不做标记，仍按原样可查。

## 使用方式

```sh
docker compose up -d --build --wait
```

访问 http://localhost:18855。可在命令前添加 `FRONTEND_PORT=其他端口`。容器运行生产版静态页面，NGINX 对前端路由做回落。结束使用后执行 `docker compose down`。

本地开发使用 Node.js 22.23.4。执行 `npm ci` 和 `npm run dev`，生产构建执行 `npm run build`。

| 演示身份 | 录入记录 | 运行演算 | 签发 | 导出签发凭证 |
|---|---|---|---|---|
| 录入员 | 是 | 是 | 否 | 是 |
| 复核员 | 否 | 是 | 是 | 是 |
| 访客 | 否 | 否 | 否 | 否 |

这些身份用于离线演示流程和页面权限。同一浏览器站点上的人可通过页面切换身份，生产部署需要另行引入身份验证才能强制实施访问控制。

## 业务演练

1. 11:10 用克秤复点珐琅面和螺纹压片的质量。
2. 沿 64 × 50 mm 的图纸从左上角录入部件中心。
3. 运行原版模定位，查看现针倾角和可用落点。
4. 切到固定窄孔带，核对贴边限值后是否仍有合格落点。
5. 检查推荐针孔与原孔的横向移位。
6. 导出位置与倾角，交给样品员在吊带上复测。

## 技术栈

Vue 3.5.47, Vue Router 5.6.1, Pinia 4.1.0, Element Plus 2.14.9, Vite 8.4.1, TypeScript 6.0.3, Node.js 22.23.4, Web Storage, NGINX, Docker Compose

## 目录结构

```text
src/                         浏览器端应用
  main.ts                    挂载 Vue、Pinia、路由和 Element Plus 组件
  Shell.vue                  全局导航与演示身份切换
  router.ts                  四个业务页面的路由与默认跳转
  store.ts                   Pinia 工作区状态与更新订阅
  library.ts                 Element Plus 按钮与状态标签封装
  library-components.d.ts    全局组件的模板类型声明
  domain/                    本项目的业务数据和计算
    records.ts               「部件称量册」的录入字段与初始样例
    controls.ts              「背针位置试算」的参数与对比方案
    analysis.ts              用质量矩估算徽章倾角和可行背针定位
  pages/                     路由页面
    Overview.vue             「样品平衡图」的示例图与当前进度
    Records.vue              「部件称量册」的维护、检索和分组筛选
    Workbench.vue            「背针位置试算」的参数调整、选样与复核结果
    Handoff.vue              「定位交接」的历史、签发与凭证下载
  components/                跨页面的界面组件
    FieldInput.vue           按字段类型显示数值、文本或选项输入
    MetricsStrip.vue         显示关键指标及读数口径
    PlotPanel.vue            把计算结果绘制成条形图或几何图
    RecordEditor.vue         编辑记录与确认删除
    RecordTable.vue          显示业务明细并进入编辑
    ResultPanel.vue          组织计算结论、指标、图表与逐项发现
    ScenarioPicker.vue       切换业务预设
    SectionHead.vue          统一页面标题与操作区
  core/                      共享数据模型与本地工作流
    types.ts                 录入记录、计算结果、快照和身份类型
    workspace.ts             项目信息、路由路径、角色权限与数字显示
    state.ts                 协调记录更新、演算与交接签发
    storage.ts               站点隔离存储、样例装载与读写保护
    validation.ts            字段范围、选项和输入转换规则
    records.ts               记录查找、分组与选样
    decision.ts              同枚样章针位分组、本班采用/留样判定与凭证理由
    exports.ts               创建和下载交接 JSON（含用途与取舍凭证）
tests/                       Node 内置测试运行器的并发签发、幂等与性能用例
  styles/                    界面样式
    base.css                 配色、字体、表单元素与通用样式
    layout.css               导航、页面栅格和响应式布局
    results.css              指标、分析图和复核结果的样式
brief.json                   场景信息、页面标题、主题色与演示流程
index.html                   Vite 应用入口文档
package.json                 运行脚本与锁定的直接依赖
package-lock.json            npm ci 使用的完整依赖锁
vite.config.ts               Vue 插件及生产构建配置
tsconfig.json                TypeScript 和 Vue 模板类型检查配置
Dockerfile                   Node.js 构建与 NGINX 静态发布
compose.yaml                 前端服务、监听端口与健康检查
nginx.conf                   静态资源缓存、健康检查和前端路由回落
.env.example                 前端端口 FRONTEND_PORT 的配置样例
```
