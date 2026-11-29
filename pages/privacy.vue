<template>
  <div class="legal">
    <h1>{{ $t('sidebar.privacyPolicy') }}</h1>
    <p class="meta">
      生效日期：2026 年 11 月 14 日 ｜ 版本：v1.0 ｜ 运营者：Crab Studio
    </p>

    <p>
      莫宁岛 MornheIsland（以下简称“本服务”）是一个面向中小学的 ClassIsland 第三方集控平台。我们深知教学数据与个人信息的重要性，本政策说明我们收集哪些信息、为什么收集、如何使用与保护，以及你享有哪些权利。
    </p>
    <p>
      我们遵循<strong>最小必要</strong>原则：只收集提供服务所必需的信息，不收集与服务无关的信息。
    </p>

    <h2>一、我们收集的信息</h2>

    <h3>1. 账号与身份信息</h3>
    <ul>
      <li>通过 CrabCity 或智教联盟统一身份认证登录后，我们获得并保存你的<strong>账号名</strong>与本服务内部的用户编号；</li>
      <li>我们<strong>不保存你的密码</strong>，也无法获取你在第三方平台的其他信息；</li>
      <li>若你开启两步验证，我们会保存你的验证密钥（加密存储）与恢复码（仅保存不可逆的哈希值）。</li>
    </ul>

    <h3>2. 教学数据</h3>
    <ul>
      <li>你创建或导入的时间表、课程表、科目、策略、设置等档案内容；</li>
      <li>你创建的班级名称、班级代号、所属学校，以及你填写的考试安排；</li>
      <li>资源的历史版本与数据快照（用于误操作后的恢复）。</li>
    </ul>

    <h3>3. 设备信息</h3>
    <ul>
      <li>ClassIsland 客户端的设备标识、所属班级、最近在线时间；</li>
      <li>插件与档案的下发记录。</li>
    </ul>
    <p>
      我们<strong>不</strong>采集设备的屏幕内容、摄像头、麦克风、精确地理位置、通讯录、相册、剪贴板或已安装应用列表。
    </p>

    <h3>4. 日志信息</h3>
    <ul>
      <li><strong>访问日志</strong>：IP 地址、请求地址与方法、浏览器标识（User-Agent）、账号名；</li>
      <li><strong>安全日志</strong>：登录与登录失败、是否首次从该 IP 登录、敏感操作（账号注销、删除或合并学校、生成委托、两步验证变更）及其结果。</li>
    </ul>
    <p>
      日志用于保障服务安全、排查故障与事后追溯。我们不会将日志用于广告或用户画像。
    </p>

    <h3>5. 委托与代登录</h3>
    <ul>
      <li>你发出的委托：班级范围、权限范围、有效期、可用人数、接受者；</li>
      <li>使用代登录码进入的人员<strong>自行填写的名称</strong>。该名称为其自述，我们无法核实真伪，仅用于事后追溯与页面水印标识。</li>
    </ul>

    <h3>6. 扫码通知</h3>
    <p>
      通过二维码提交通知时，我们收集提交者填写的姓名或称呼、通知内容与提交 IP，用于内容展示、频率限制与必要的责任追溯。
    </p>

    <h3>7. 天气信息</h3>
    <p>
      看板可显示天气与气象预警。该功能由我们向第三方天气服务按<strong>地点编码</strong>查询并缓存结果，不涉及你的精确定位。
    </p>

    <h2>二、我们不会收集的信息</h2>
    <p>
      我们不收集你的密码、身份证件号码、手机号码、生物识别信息、精确位置、通讯录、相册、剪贴板内容，也不接入第三方广告或用户行为分析 SDK。
    </p>

    <h2>三、本地存储</h2>
    <p>为保持登录状态与个性化设置，本服务在你的浏览器本地保存以下内容，它们不会被自动上传：</p>
    <ul>
      <li><code>token</code>：登录凭证，用于证明你的身份；</li>
      <li><code>mi-board-settings-v1</code>：大屏看板的显示设置，若你上传了背景图，其压缩后的副本也保存在本机；</li>
      <li><code>mi-dismissed-notices-v1</code>：已读公告的编号；</li>
      <li><code>mi-login-redirect</code>：登录成功后的回跳地址。</li>
    </ul>
    <p>
      你可以随时清除浏览器数据来删除上述内容；清除登录凭证后需要重新登录。
    </p>

    <h2>四、信息的共享与委托处理</h2>
    <p>我们不会出售你的个人信息。仅在下列情形下与第三方共享或委托其处理：</p>
    <ul>
      <li><strong>身份认证服务商</strong>（CrabCity、智教联盟）：完成登录所必需；</li>
      <li><strong>天气数据服务商</strong>（和风天气）：仅传递地点编码以获取天气与预警；</li>
      <li><strong>云服务器与内容分发服务商</strong>：为本服务提供托管、加速与安全防护；</li>
      <li><strong>运营公告服务</strong>：用于下发服务公告与安全提示，不包含个人信息。</li>
    </ul>
    <p>
      此外，当你主动将资源共享给学校，或将班级委托给他人时，相应的数据会对该校成员或受托人可见——这是共享功能本身的含义，请在上传前自行判断内容是否适宜共享。
    </p>
    <p>
      因法律法规要求、司法或行政机关依法要求，我们可能提供必要的信息。
    </p>

    <h2>五、存储地点与期限</h2>
    <ul>
      <li>本服务的数据存储于中华人民共和国境内的服务器。</li>
      <li><strong>教学数据</strong>：在你的账号存续期间保存；你删除资源即删除该资源（快照按下方规则保留）；注销账号时删除你的个人资源，你在学校中共享的资源会保留给该校继续使用。</li>
      <li><strong>访问与安全日志</strong>：依照《中华人民共和国网络安全法》的要求留存<strong>不少于六个月</strong>；为便于事后追溯，我们实践中会保留更长时间。</li>
      <li><strong>设备在线记录</strong>：随设备与班级的绑定关系保存，解绑或删除班级后不再保留。</li>
      <li><strong>数据快照</strong>：为支持误操作恢复，每份资源保留最近约 200 份变更前的快照，超出后自动清理。</li>
    </ul>

    <h2>六、我们如何保护信息</h2>
    <ul>
      <li>全站使用 HTTPS 传输；</li>
      <li>两步验证采用标准的动态口令（TOTP）算法，验证密钥以 AES-256-GCM 加密存储，恢复码仅保存哈希值；</li>
      <li>注销账号、删除或合并学校、生成委托等敏感操作，要求重新验证身份；</li>
      <li>你可以随时在“账号安全”页面查看登录记录、冻结全部登录凭证；</li>
      <li>委托权限按能力位细分、可随时撤销，撤销与过期即时生效；</li>
      <li>管理操作留有审计记录，可追溯到具体账号、时间与 IP。</li>
    </ul>
    <p>
      但请理解：任何技术措施都无法保证绝对安全。请勿向他人透露你的登录凭证、委托链接或代登录码。
    </p>

    <h2>七、你的权利</h2>
    <ul>
      <li><strong>查阅与更正</strong>：你可以在控制台查看并修改你的班级、资源与账号信息；</li>
      <li><strong>删除</strong>：你可以删除自己的资源与班级；</li>
      <li><strong>注销</strong>：你可以在“用户中心”申请注销账号；</li>
      <li><strong>撤回同意</strong>：你可以关闭两步验证、撤销委托、取消资源共享；</li>
      <li><strong>复制</strong>：如需导出你的教学数据，可通过下方邮箱向我们申请，我们会在核实身份后以合理方式提供。</li>
    </ul>
    <p>
      我们将在收到你的请求并核实身份后 15 个工作日内处理。若你对我们的处理有异议，可通过下方邮箱投诉，我们会及时答复。
    </p>

    <h2>八、未成年人保护</h2>
    <p>
      本服务的使用者中可能包含未成年人，且主要场景为中小学校。我们仅收集提供服务所必需的最少信息，不进行用户画像或精准推送。
    </p>
    <p>
      不满十四周岁的未成年人使用本服务，应当取得其监护人的同意；学校组织学生使用时，应当履行相应的告知与保护义务。监护人如发现未成年人未经同意使用本服务，可联系我们删除相关信息。
    </p>

    <h2>九、本政策的更新</h2>
    <p>
      我们可能根据法律法规或服务变化更新本政策。更新后的政策将在本页面公布并标注生效日期；若变更实质性扩大信息收集范围或影响你的权利，我们会以站内公告等方式提示。
    </p>

    <h2>十、联系我们</h2>
    <p>
      运营者：Crab Studio<br />
      联系邮箱：<a href="mailto:heycrab@petalmail.com">heycrab@petalmail.com</a><br />
      服务网址：mornheisland.heycrab.xyz<br />
      备案号：鲁ICP备2020045185号-2
    </p>

    <p class="foot">
      另请阅读 <NuxtLink to="/terms">《用户协议》</NuxtLink>。
    </p>
  </div>
</template>

<script setup lang="ts">
const { t } = useI18n();
definePageMeta({ title: "pageTitle.privacy" });
</script>

<style scoped>
.legal {
  max-width: 46rem;
  margin: 0 auto;
  line-height: 1.85;
  font-size: 15px;
}
.legal h1 {
  font-size: 1.6rem;
  font-weight: 600;
  margin-bottom: 0.35rem;
}
.legal .meta {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
  margin-bottom: 2rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--el-border-color-lighter, #ebeef5);
}
.legal h2 {
  font-size: 1.05rem;
  font-weight: 600;
  margin: 1.9rem 0 0.6rem;
}
.legal h3 {
  font-size: 0.95rem;
  font-weight: 600;
  margin: 1.2rem 0 0.4rem;
  color: var(--el-text-color-regular, #606266);
}
.legal p {
  margin: 0.6rem 0;
  color: var(--el-text-color-regular, #606266);
}
.legal ul {
  margin: 0.6rem 0;
  padding-left: 1.25rem;
  list-style: disc;
  color: var(--el-text-color-regular, #606266);
}
.legal li {
  margin: 0.3rem 0;
}
.legal code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.85em;
  padding: 0.1em 0.35em;
  border-radius: 4px;
  background: var(--el-fill-color-light, #f5f7fa);
}
.legal strong {
  color: var(--el-text-color-primary, #303133);
  font-weight: 600;
}
.legal a {
  color: var(--el-color-primary, #409eff);
}
.legal .foot {
  margin-top: 2.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--el-border-color-lighter, #ebeef5);
  font-size: 13px;
}
</style>
