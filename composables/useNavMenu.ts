// （2026-12-05 18:45）把控制台菜单抽成单一数据源。
// 之前菜单只写在 components/layouts/AppSidebar.vue 里，顶栏 / 二级栏 / 移动端抽屉
// 要各写一份，权限裁剪（adminOnly / restricted / cap）很容易出现三处不一致，
// 所以这里统一成 useNavMenu()：谁需要菜单谁调它，裁剪只做一次。
//
// 注意：这仍然只是「显示层」。能做什么永远以后端 scopeOf / canWrite 为准，
// 前端少画一个入口不等于多了一层防护。
import {
  HomeFilled,
  MagicStick,
  Picture,
  Notebook,
  ChatLineSquare,
  UploadFilled,
  Timer,
  Collection,
  Lock,
  Grid,
  Calendar,
  School,
  OfficeBuilding,
  Share,
  UserFilled,
  Monitor,
  Platform,
  FirstAidKit,
  Download,
  RefreshLeft,
  Management,
  User,
  Key,
  Connection,
  Switch,
} from "@element-plus/icons-vue";

export interface NavItem {
  path: string;
  label: string;
  icon: any;
  /** 传了就在新标签页打开（用于看板这种裸页面） */
  target?: string;
  /**
   * 需要的能力位。主账号（kind=owner）恒为全权，所以这里只对
   * 子账户/代登录这类受限身份起作用 —— 它只影响「显示」，校验仍在后端。
   */
  cap?: string;
  /** 只有完整账号（主账号/受托来的主账号）才看得到 */
  restricted?: boolean;
  /** 只有管理员（JWT 里 admin:true）才看得到 */
  adminOnly?: boolean;
}

export interface NavGroup {
  key: string;
  label: string;
  icon?: any;
  items: NavItem[];
  /** 整组只对管理员显示（组内各项不再单独标 adminOnly） */
  adminOnly?: boolean;
  /**
   * 是否作为顶栏的一级入口。false 表示这组只出现在二级栏 / 用户下拉里
   * （个人中心、账号安全属于账号本身，不该占一个顶级位置）。
   */
  topLevel: boolean;
}

export function useNavMenu() {
  const { t } = useI18n();
  const userStore = useUserStore();
  const route = useRoute();

  // （2026-12-05 18:45）一级划分按新导航稿来：主页 / 教学资源 / 组织管理 / 集控运维 / 管理。
  // 原「系统」组拆开：配置备份、数据恢复并入集控运维；个人中心、账号安全进用户下拉。
  const allGroups = computed<NavGroup[]>(() => [
    {
      key: "home",
      label: t("nav.groups.home"),
      icon: HomeFilled,
      topLevel: true,
      items: [
        { path: "/", label: t("sidebar.items.dashboard"), icon: HomeFilled },
        { path: "/quickcreate", label: t("sidebar.items.quickCreate"), icon: MagicStick, restricted: true },
        // 看板是裸页面（layout: false），新标签页打开，不会把控制台顶掉
        { path: "/board", label: t("sidebar.items.board"), icon: Picture, target: "_blank" },
      ],
    },
    {
      key: "resources",
      label: t("nav.groups.resources"),
      icon: Notebook,
      topLevel: true,
      items: [
        { path: "/classplan", label: t("sidebar.items.archive"), icon: Notebook },
        { path: "/import", label: t("sidebar.items.importArchive"), icon: UploadFilled, cap: "resource.edit" },
        { path: "/timelayout", label: t("sidebar.items.timeLayout"), icon: Timer },
        { path: "/subjects", label: t("sidebar.items.subjects"), icon: Collection },
        { path: "/policy", label: t("sidebar.items.policy"), icon: Lock },
        { path: "/layout", label: t("sidebar.items.layout"), icon: Grid },
        { path: "/exams", label: t("sidebar.items.exams"), icon: Calendar },
        // （2026-12-26 17:55）换课 / 当日调课：按日期覆盖某天的课表（换科目 / 两节对调）
        { path: "/swap", label: t("sidebar.items.swap"), icon: Switch },
      ],
    },
    {
      key: "org",
      label: t("nav.groups.org"),
      icon: School,
      topLevel: true,
      items: [
        { path: "/classes", label: t("sidebar.items.classes"), icon: School },
        { path: "/schools", label: t("sidebar.items.schools"), icon: OfficeBuilding, restricted: true },
        { path: "/grants", label: t("sidebar.items.grants"), icon: Share, restricted: true },
        { path: "/subaccounts", label: t("sidebar.items.subaccounts"), icon: UserFilled, restricted: true },
      ],
    },
    {
      key: "ops",
      label: t("nav.groups.ops"),
      icon: Monitor,
      topLevel: true,
      items: [
        { path: "/devices", label: t("sidebar.items.devices"), icon: Monitor, cap: "device.control" },
        // （2026-12-19 02:45）P1.5 控制台「看板」单页：设备与配对 / 配置下发 / 素材库
        { path: "/boards", label: t("sidebar.items.boards"), icon: Picture },
        // （2026-12-12 21:40）Class Widgets 2 集控：与 CI 设备同属集控运维，但协议与指令独立
        { path: "/cw2", label: t("sidebar.items.cw2"), icon: Platform, cap: "device.control" },
    { path: "/plugins", label: t("sidebar.items.plugins"), icon: Grid, cap: "device.control" },
        { path: "/health", label: t("sidebar.items.health"), icon: FirstAidKit },
        { path: "/backup", label: t("sidebar.items.backup"), icon: Download, restricted: true },
        { path: "/snapshots", label: t("sidebar.items.snapshots"), icon: RefreshLeft },
      ],
    },
    {
      key: "admin",
      label: t("nav.groups.admin"),
      icon: Management,
      topLevel: true,
      adminOnly: true,
      items: [
        { path: "/admin/accounts", label: t("nav.items.adminAccounts"), icon: UserFilled },
        // （2026-12-05 21:5x）账号申诉处理台：封禁用户提交的申诉在这里闭环
        { path: "/admin/appeals", label: t("nav.items.adminAppeals"), icon: ChatLineSquare },
        { path: "/admin/audit", label: t("nav.items.adminAudit"), icon: Notebook },
      ],
    },
    {
      key: "account",
      label: t("nav.groups.account"),
      icon: User,
      topLevel: false,
      items: [
        { path: "/profile", label: t("sidebar.items.profile"), icon: User },
        { path: "/security", label: t("sidebar.items.security"), icon: Key },
        // 开发者（访问令牌 / MCP）放在账户组：它属于「我这个账号的凭据」，不是平台管理功能
        { path: "/developer", label: t("sidebar.items.developer"), icon: Connection },
      ],
    },
  ]);

  const fullAccount = computed(() => {
    const kind = userStore.capKind;
    return kind === "owner" || kind === "grantee";
  });

  /** 按账号身份裁剪后的菜单（空组直接丢掉，避免顶栏出现点进去是空的入口） */
  const groups = computed<NavGroup[]>(() =>
    allGroups.value
      .filter((g) => !g.adminOnly || userStore.isAdmin)
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => {
          if (it.restricted && !fullAccount.value) return false;
          if (it.adminOnly && !userStore.isAdmin) return false;
          if (it.cap && !userStore.hasCap(it.cap)) return false;
          return true;
        }),
      }))
      .filter((g) => g.items.length > 0),
  );

  /** 顶栏只画 topLevel 的组 */
  const topGroups = computed<NavGroup[]>(() => groups.value.filter((g) => g.topLevel));

  function isActive(item: { path: string }): boolean {
    if (item.path === "/") return route.path === "/";
    return route.path === item.path || route.path.startsWith(item.path + "/");
  }

  /** 当前页面属于哪一组：按「最长路径前缀」匹配，避免 /classes 被 /classplan 之类的前缀误伤 */
  const activeGroup = computed<NavGroup | null>(() => {
    let hit: NavGroup | null = null;
    let best = -1;
    for (const g of groups.value) {
      for (const it of g.items) {
        if (isActive(it) && it.path.length > best) {
          best = it.path.length;
          hit = g;
        }
      }
    }
    return hit;
  });

  return { groups, topGroups, activeGroup, isActive, fullAccount };
}
