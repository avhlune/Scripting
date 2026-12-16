// ============================================================================
// Node management page — admin-only create / delete of monitored nodes.
// S: Single Purpose — node CRUD UI for one instance; I/O delegated to server.ts.
// P: consumes useMonitor() + server admin ports; never touches fetch directly.
// E: endpoint + credentials come from the active instance, nothing hardcoded.
// ============================================================================
import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  Pasteboard,
  ScrollView,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  useObservable,
  useState,
} from "scripting";
import { useMonitor } from "../context/Monitor";
import {
  createClient,
  deleteClient,
  getClientToken,
  buildInstallCommands,
  type CreatedClient,
} from "../class/server";
import type { Instance, NodeBasicInfo } from "../class/types";

export function View() {
  const dismiss = Navigation.useDismiss();
  const monitor = useMonitor();
  const inst = monitor.instance.value;
  const version = useObservable<number>(0);

  // Reload node list after a create/delete and bump local re-render.
  async function refresh() {
    await monitor.reload();
    version.setValue(version.value + 1);
  }

  async function openCreate() {
    if (!inst) return;
    await Navigation.present({
      element: <CreateView instance={inst} onDone={refresh} />,
    });
  }

  const nodes = monitor.nodes.value;

  return (
    <NavigationStack>
      <List
        navigationTitle={"管理节点"}
        navigationBarTitleDisplayMode={"inline"}
        toolbar={{
          cancellationAction: [<Button title={"完成"} action={dismiss} />],
          topBarTrailing: [
            <Button title={"新增"} systemImage={"plus"} action={openCreate} />,
          ],
        }}
      >
        <Section
          header={<Text>已接入节点（{nodes.length}）</Text>}
          footer={
            <Text>
              新增节点会在 Lite-Plus 面板创建一台被监控服务器并生成接入 Token；
              在目标主机运行接入命令即可上线。删除不可恢复。
            </Text>
          }
        >
          {nodes.length === 0 ? (
            <Text foregroundStyle={"secondaryLabel"}>暂无节点，点击右上角新增</Text>
          ) : (
            nodes.map((node) => (
              <NodeManageRow key={node.uuid} node={node} instance={inst} onChanged={refresh} />
            ))
          )}
        </Section>
      </List>
    </NavigationStack>
  );
}

function NodeManageRow({
  node,
  instance,
  onChanged,
}: {
  node: NodeBasicInfo;
  instance: Instance | null;
  onChanged: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string>("");

  async function showToken() {
    if (!instance) return;
    setBusy(true);
    setMsg("");
    try {
      const token = await getClientToken(instance.baseUrl, node.uuid, instance.auth);
      await Navigation.present({
        element: (
          <InstallView
            instance={instance}
            created={{ uuid: node.uuid, token }}
            name={node.name}
          />
        ),
      });
    } catch (e: any) {
      setMsg(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!instance) return;
    await Navigation.present({
      element: (
        <DeleteConfirm
          name={node.name}
          onConfirm={async () => {
            setBusy(true);
            setMsg("");
            try {
              await deleteClient(instance.baseUrl, node.uuid, instance.auth);
              await onChanged();
            } catch (e: any) {
              setMsg(e?.message || String(e));
              setBusy(false);
            }
          }}
        />
      ),
    });
  }

  return (
    <VStack
      alignment={"leading"}
      spacing={2}
      trailingSwipeActions={{
        allowsFullSwipe: false,
        actions: [
          <Button title={"删除"} role={"destructive"} action={confirmDelete} />,
          <Button title={"接入命令"} action={showToken} />,
        ],
      }}
    >
      <HStack>
        <VStack alignment={"leading"} spacing={1}>
          <Text font={"headline"} lineLimit={1}>
            {node.name}
          </Text>
          <Text font={"caption"} foregroundStyle={"secondaryLabel"} lineLimit={1}>
            {node.uuid}
          </Text>
        </VStack>
        <Spacer />
        {busy ? (
          <Image systemName={"arrow.triangle.2.circlepath"} foregroundStyle={"systemGray"} />
        ) : (
          <HStack spacing={10}>
            <Button action={showToken}>
              <Image systemName={"qrcode"} />
            </Button>
            <Button role={"destructive"} action={confirmDelete}>
              <Image systemName={"trash"} foregroundStyle={"systemRed"} />
            </Button>
          </HStack>
        )}
      </HStack>
      {msg ? (
        <Text font={"caption"} foregroundStyle={"systemRed"}>
          {msg}
        </Text>
      ) : null}
    </VStack>
  );
}

function CreateView({
  instance,
  onDone,
}: {
  instance: Instance;
  onDone: () => Promise<void> | void;
}) {
  const dismiss = Navigation.useDismiss();
  const [name, setName] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const created = useObservable<CreatedClient | null>(null);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const res = await createClient(instance.baseUrl, name, instance.auth);
      created.setValue(res);
      await onDone();
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <NavigationStack>
      <List
        navigationTitle={"新增节点"}
        navigationBarTitleDisplayMode={"inline"}
        toolbar={{
          cancellationAction: [<Button title={"关闭"} action={dismiss} />],
          confirmationAction: created.value
            ? []
            : [<Button title={busy ? "创建中…" : "创建"} action={create} disabled={busy} />],
        }}
      >
        {created.value ? (
          <InstallSection
            instance={instance}
            created={created.value}
            name={name.trim() || created.value.uuid}
          />
        ) : (
          <Section
            header={<Text>节点名称</Text>}
            footer={<Text>{error || "留空将由服务器随机命名。"}</Text>}
          >
            <TextField
              title={"名称"}
              prompt={"例如：东京-1"}
              value={name}
              onChanged={setName}
            />
            <Button action={create} disabled={busy}>
              <HStack>
                <Image systemName={"plus.circle"} />
                <Text>{busy ? "创建中…" : "创建节点"}</Text>
              </HStack>
            </Button>
          </Section>
        )}
      </List>
    </NavigationStack>
  );
}

/** Standalone install page (used when viewing an existing node's token). */
function InstallView({
  instance,
  created,
  name,
}: {
  instance: Instance;
  created: CreatedClient;
  name: string;
}) {
  const dismiss = Navigation.useDismiss();
  return (
    <NavigationStack>
      <List
        navigationTitle={"接入命令"}
        navigationBarTitleDisplayMode={"inline"}
        toolbar={{ cancellationAction: [<Button title={"完成"} action={dismiss} />] }}
      >
        <InstallSection instance={instance} created={created} name={name} />
      </List>
    </NavigationStack>
  );
}

/** Shared section: shows uuid/token + copyable install commands. */
function InstallSection({
  instance,
  created,
  name,
}: {
  instance: Instance;
  created: CreatedClient;
  name: string;
}) {
  const commands = buildInstallCommands(instance.baseUrl, created.token);
  return (
    <>
      <Section
        header={<Text>节点已就绪 · {name}</Text>}
        footer={<Text>在目标服务器上运行任一接入方式即可上线。</Text>}
      >
        <CopyRow label={"UUID"} value={created.uuid} mono />
        <CopyRow label={"Token"} value={created.token} mono secure />
      </Section>

      {commands.map((c) => (
        <Section key={c.label} header={<Text>{c.label}</Text>}>
          <VStack alignment={"leading"} spacing={8} padding={{ vertical: 4 }}>
            <Text font={"caption"} fontDesign={"monospaced"} foregroundStyle={"label"}>
              {c.command}
            </Text>
            <Button
              action={() => {
                Pasteboard.setString(c.command);
              }}
            >
              <HStack spacing={4}>
                <Image systemName={"doc.on.doc"} />
                <Text>复制命令</Text>
              </HStack>
            </Button>
          </VStack>
        </Section>
      ))}
    </>
  );
}

function CopyRow({
  label,
  value,
  mono,
  secure,
}: {
  label: string;
  value: string;
  mono?: boolean;
  secure?: boolean;
}) {
  const [revealed, setRevealed] = useState<boolean>(!secure);
  const shown = revealed ? value : "••••••••••••";
  return (
    <HStack>
      <Text foregroundStyle={"secondaryLabel"}>{label}</Text>
      <Spacer />
      <Text
        font={"caption"}
        fontDesign={mono ? "monospaced" : undefined}
        lineLimit={1}
        foregroundStyle={"label"}
      >
        {shown}
      </Text>
      {secure ? (
        <Button action={() => setRevealed(!revealed)}>
          <Image systemName={revealed ? "eye.slash" : "eye"} />
        </Button>
      ) : null}
      <Button
        action={() => {
          Pasteboard.setString(value);
        }}
      >
        <Image systemName={"doc.on.doc"} />
      </Button>
    </HStack>
  );
}

function DeleteConfirm({ name, onConfirm }: { name: string; onConfirm: () => Promise<void> | void }) {
  const dismiss = Navigation.useDismiss();
  return (
    <NavigationStack>
      <ScrollView navigationTitle={"删除节点"} navigationBarTitleDisplayMode={"inline"}>
        <VStack spacing={16} padding={20}>
          <Image systemName={"exclamationmark.triangle.fill"} font={44} foregroundStyle={"systemRed"} />
          <Text font={"headline"} multilineTextAlignment={"center"}>
            确定要删除「{name}」？
          </Text>
          <Text font={"footnote"} foregroundStyle={"secondaryLabel"} multilineTextAlignment={"center"}>
            将从 Lite-Plus 面板移除该节点及其历史数据，此操作不可恢复。
          </Text>
          <HStack spacing={12}>
            <Button action={() => dismiss()}>
              <Text padding={8}>取消</Text>
            </Button>
            <Button
              role={"destructive"}
              action={async () => {
                dismiss();
                await onConfirm();
              }}
            >
              <HStack padding={8} spacing={4}>
                <Image systemName={"trash"} foregroundStyle={"white"} />
                <Text foregroundStyle={"white"}>删除</Text>
              </HStack>
            </Button>
          </HStack>
        </VStack>
      </ScrollView>
    </NavigationStack>
  );
}
