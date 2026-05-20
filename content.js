(function () {
  "use strict";

  if (!location.pathname.includes("/ai-tools/workflows")) return;
  if (window.__RUNWAY_QUEUE_OVERLAY_LOADED__) return;
  window.__RUNWAY_QUEUE_OVERLAY_LOADED__ = true;

  const STORAGE_KEY_BASE = "runwayQueueOverlayStateV6";
  const SHARED_STORAGE_KEY_BASE = "runwayQueueOverlaySharedStateV1";
  const SHARED_SNAPSHOT_VERSION = 2;
  const SHARED_SNAPSHOT_KEEP_MS = 2 * 60 * 60 * 1000;
  const WINDOW_INSTANCE_KEY = "runwayQueueOverlayWindowIdV1";
  const LEGACY_STORAGE_MIGRATED_KEY_BASE = `${STORAGE_KEY_BASE}::legacyMigrated`;
  const WORKFLOW_KEY = getWorkflowKeyFromLocation();
  const LEGACY_STORAGE_KEY = `${STORAGE_KEY_BASE}::${encodeURIComponent(WORKFLOW_KEY)}`;
  const STORAGE_KEY_INSTANCE_PREFIX = `${LEGACY_STORAGE_KEY}::localStateV2::instance::`;
  const SHARED_STORAGE_SCOPE = "global-workflows-v2";
  const SHARED_STORAGE_KEY = `${SHARED_STORAGE_KEY_BASE}::${SHARED_STORAGE_SCOPE}`;
  const SHARED_INSTANCE_KEY_PREFIX = `${SHARED_STORAGE_KEY}::instance::`;
  const RUN_HANDOFF_KEY = `${SHARED_STORAGE_KEY}::runHandoff`;
  const INSTANCE_ID = getOrCreateWindowInstanceId();
  const TASK_ID_PREFIX = "task";
  const MAX_CONCURRENCY_CAP = 5;
  const MAX_REPEAT_COUNT = 99;
  const RETRY_DELAY_MS = 30 * 1000;
  const QUEUE_RECHECK_MS = 30000;
  const THROTTLE_RECHECK_MS = 5000;
  const RUN_CONFIRM_GRACE_MS = 15000;
  const NODE_SUBMIT_COOLDOWN_MS = 3000;
  const MINI_POSITION_OFFSET_Y = 15;
  const FORCE_SEQUENTIAL_MODE = false;
  const TEXT_PROMPT_LIMIT_WARN = 3600;
  const TEXT_PROMPT_LIMIT_HARD = 3500;

  const STATUS = {
    PENDING: "pending",
    RUNNING: "running",
    COMPLETED: "completed",
    ERROR: "error",
    TEXT_TOO_LONG: "text_too_long",
    RETRY_WAIT: "retry_wait",
    WAIT_UPSTREAM: "wait_upstream"
  };

  const RUN_LABELS = ["run", "generate", "render", "execute", "\u8fd0\u884c", "\u751f\u6210", "\u6267\u884c"];
  const STOP_LABELS = ["stop", "cancel", "\u505c\u6b62", "\u53d6\u6d88"];

  const THROTTLE_KEYWORDS = [
    "too many tasks are running",
    "too many tasks",
    "running or pending",
    "rate limit",
    "please wait",
    "\u4efb\u52a1\u8fc7\u591a",
    "\u592a\u591a\u4efb\u52a1",
    "\u5e76\u53d1\u4e0a\u9650",
    "\u6392\u961f\u4e2d"
  ];

  const ERROR_KEYWORDS = [
    "blocked",
    "moderation",
    "safety",
    "not approved",
    "rejected",
    "not available in explore mode",
    "switch to credits mode",
    "choose 720p",
    "1080p is not available in explore mode",
    "explore mode does not support 1080p",
    "failed",
    "error",
    "\u62e6\u622a",
    "\u5ba1\u6838",
    "\u8fdd\u89c4",
    "\u4ec5\u652f\u6301720p",
    "explore \u6a21\u5f0f\u4e0b\uff0c\u89c6\u9891\u5206\u8fa8\u7387\u53ea\u652f\u6301720p",
    "\u8bf7\u5207\u6362\u5230credits mode",
    "\u5f02\u5e38",
    "\u5931\u8d25"
  ];

  const BLOCKED_KEYWORDS = [
    "blocked",
    "moderation",
    "safety",
    "not approved",
    "rejected",
    "\u62e6\u622a",
    "\u5ba1\u6838",
    "\u8fdd\u89c4"
  ];

  const MODE_LIMIT_KEYWORDS = [
    "not available in explore mode",
    "switch to credits mode",
    "choose 720p",
    "1080p is not available in explore mode",
    "explore mode does not support 1080p",
    "\u4ec5\u652f\u6301720p",
    "explore \u6a21\u5f0f\u4e0b\uff0c\u89c6\u9891\u5206\u8fa8\u7387\u53ea\u652f\u6301720p",
    "\u8bf7\u5207\u6362\u5230credits mode"
  ];

  const TEXT_PROMPT_LIMIT_KEYWORDS = [
    "invalid task options",
    "textprompt",
    "too big",
    "<=3500",
    "3500 characters",
    "3500 character",
    "expected string to have <=3500",
    "字符串长度应<=3500",
    "字符串长度应 <=3500",
    "过大",
    "字数超限"
  ];

  const SUCCESS_KEYWORDS = [
    "completed",
    "succeeded",
    "success",
    "done",
    "finished",
    "\u5df2\u5b8c\u6210",
    "\u751f\u6210\u5b8c\u6210"
  ];

  const RUNNING_HINTS = [
    "running",
    "processing",
    "generating",
    "in progress",
    "\u8fd0\u884c\u4e2d",
    "\u751f\u6210\u4e2d",
    "\u5904\u7406\u4e2d"
  ];

  const MODEL_KEYWORDS = [
    "nano banana",
    "flux",
    "veo",
    "kling",
    "sora",
    "seedream",
    "gen-",
    "image",
    "video",
    "text to image",
    "text to video",
    "\u56fe\u50cf",
    "\u56fe\u7247",
    "\u89c6\u9891",
    "\u751f\u6210"
  ];

  const NON_MODEL_KEYWORDS = [
    "prompt",
    "input",
    "output",
    "branch",
    "merge",
    "utility",
    "\u63d0\u793a\u8bcd",
    "\u8f93\u5165",
    "\u8f93\u51fa",
    "\u5de5\u5177"
  ];

  const INPUT_NODE_EXACT_NAMES = new Set([
    "image",
    "video",
    "audio",
    "prompt",
    "text",
    "mask",
    "input",
    "\u56fe\u7247",
    "\u56fe\u50cf",
    "\u89c6\u9891",
    "\u97f3\u9891",
    "\u63d0\u793a\u8bcd",
    "\u6587\u672c",
    "\u906e\u7f69",
    "\u8f93\u5165",
    "\u7d20\u6750",
    "\u53c2\u8003\u56fe"
  ]);

  const INPUT_NODE_HINTS = [
    "upload",
    "reference",
    "ref image",
    "source image",
    "input image",
    "choose file",
    "drag",
    "drop",
    "\u4e0a\u4f20",
    "\u53c2\u8003",
    "\u7d20\u6750",
    "\u62d6\u62fd",
    "\u8f93\u5165\u56fe",
    "\u539f\u56fe"
  ];

  const TOPAZ_HINTS = ["topaz", "topaz ai", "upscale video"];
  // Safety guard: do not auto-open node native menu while users are operating canvas.
  const ENABLE_AUTO_MODEL_MENU_PROBE = false;
  const ENABLE_AUTO_RENAME_ON_NODE_CREATE = true;
  const VIDEO_PRODUCER_HINTS = [
    "video",
    "seedance",
    "veo",
    "kling",
    "sora",
    "runway",
    "gen-4",
    "vidu",
    "pixverse",
    "\u89c6\u9891",
    "\u751f\u6210\u89c6\u9891"
  ];

  const MODEL_MENU_ACTION_KEYWORDS = [
    "edit name",
    "set as thumbnail",
    "download image",
    "convert to image node",
    "swap node",
    "lock node",
    "duplicate",
    "delete",
    "\u7f16\u8f91",
    "\u7f29\u7565\u56fe",
    "\u4e0b\u8f7d",
    "\u8f6c\u6362",
    "\u66ff\u6362",
    "\u9501\u5b9a",
    "\u590d\u5236",
    "\u5220\u9664"
  ];

  const state = {
    tasks: [],
    taskGroups: [],
    nextGroupSeq: 2,
    nextNodeRenameSeq: 1,
    nodeRenameMap: {},
    autoDownload: false,
    downloadSubfolder: "",
    outputPathDisplay: "",
    lastAbsoluteOutputPath: "",
    timeoutSec: 180,
    runIntervalSec: 2,
    maxConcurrency: 2,
    downloadedKeys: {}
  };

  const runtime = {
    isRunning: false,
    stopRequested: false,
    appendGroupId: "",
    activeExecGroupId: "",
    logLines: [],
    downloadedInThisRun: 0,
    pickedDirHandle: null,
    pickedDirName: "",
    monitorTimer: null,
    monitorBusy: false,
    draftTasks: [],
    draftVisible: false,
    pendingAddNodes: [],
    pendingAddSource: "",
    pendingAddGroupId: "",
    groupPickerVisible: false,
    miniRestoreRect: null,
    nodeSubmitCooldowns: {},
    queueOwnedOnly: false,
    runToken: 0,
    runStartedAt: 0,
    preRunAssetKeys: new Set(),
    completedNodeIdsForDownload: new Set(),
    instanceId: INSTANCE_ID,
    instanceAliases: new Set([INSTANCE_ID]),
    workflowKey: WORKFLOW_KEY,
    sharedPublishTimer: null,
    sharedPublishInFlight: false,
    sharedPublishAgain: false,
    sharedLastFingerprint: "",
    sharedDirtyHintShown: false,
    sharedRemoteFingerprint: "",
    windowLabel: "",
    lastHandledHandoffId: "",
    remoteSyncTimer: null,
    remoteSyncInFlight: false,
    remoteSyncAgain: false,
    statusTickTimer: null,
    modelResolveTimer: null,
    modelResolveBusy: false,
    modelResolveQueued: false,
    textPromptWarnedKeys: new Set(),
    textPromptObserver: null,
    nodeQueueObserver: null,
    nodeQueueScanTimer: null,
    renamingNodeIds: new Set(),
    knownModelNodeIds: new Set(),
    nodeRenameBootstrapped: false,
    autoRenameQueue: new Set(),
    autoRenameTimer: null,
    autoRenameBusy: false,
    downloadNameCounters: {}
  };

  const refs = {};

  init();

  async function init() {
    await hydrateStableInstanceId();
    runtime.windowLabel = buildWindowLabel(runtime.instanceId);
    restoreState();
    createPanel();
    bindRuntimeMessageEvents();
    bindEvents();
    bindCrossWindowSyncEvents();
    bindTextPromptLimitGuard();
    bindNodeQueueButtons();
    renderAll();
    scheduleModelInfoResolve(true);
    log("\u63d2\u4ef6\u5df2\u52a0\u8f7d\uff0c\u8bf7\u5148\u8bc6\u522b\u4efb\u52a1\u518d\u5f00\u59cb\u751f\u6210\u3002");
    log(`\u7a97\u53e3ID\uff1a${runtime.instanceId}`);
    log(`\u5f53\u524d${runtime.windowLabel}\uff0c\u4ec5\u672c\u7a97\u53e3\u4efb\u52a1\u53ef\u7f16\u8f91\uff0c\u8de8\u7a97\u53e3\u4efb\u52a1\u4ec5\u8bfb\u663e\u793a\u4f46\u53ef\u968f\u961f\u5217\u81ea\u52a8\u6267\u884c\u3002`);
    log("\u6a21\u578b\u540d\u79f0\u81ea\u52a8\u8bc6\u522b\u5df2\u542f\u7528\uff0c\u65e0\u9700\u624b\u52a8\u6253\u5f00\u8282\u70b9\u83dc\u5355\u3002");
  }

  function bindNodeQueueButtons() {
    const scan = () => {
      if (runtime.nodeQueueScanTimer) {
        clearTimeout(runtime.nodeQueueScanTimer);
      }
      runtime.nodeQueueScanTimer = setTimeout(() => {
        runtime.nodeQueueScanTimer = null;
        refreshNodeQueueButtons();
      }, 80);
    };

    refreshNodeQueueButtons();
    if (runtime.nodeQueueObserver) {
      try {
        runtime.nodeQueueObserver.disconnect();
      } catch (err) {}
    }
    runtime.nodeQueueObserver = new MutationObserver(() => scan());
    runtime.nodeQueueObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "data-id", "data-nodeid", "aria-selected"]
    });
  }

  function refreshNodeQueueButtons() {
    const nodes = Array.from(document.querySelectorAll(".react-flow__node"));
    for (const nodeEl of nodes) {
      if (!nodeEl || !isVisible(nodeEl)) continue;
      const nodeText = `${getNodeName(nodeEl)} ${(nodeEl.innerText || "").trim()}`.toLowerCase();
      const shouldShow = isModelTaskNode(nodeEl, nodeText);
      const existingBtn = nodeEl.querySelector(".rq-node-queue-btn");
      if (!shouldShow) {
        if (existingBtn && existingBtn.parentNode) existingBtn.parentNode.removeChild(existingBtn);
        continue;
      }

      const computed = window.getComputedStyle(nodeEl);
      if (computed && computed.position === "static") {
        nodeEl.style.position = "relative";
      }
      if (computed && (computed.overflow === "hidden" || computed.overflow === "clip")) {
        nodeEl.style.overflow = "visible";
      }
      trackAutoRenameCandidate(nodeEl);

      if (existingBtn) continue;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rq-node-queue-btn nodrag nopan nowheel";
      btn.textContent = "\u6392\u961f";
      btn.title = "\u52a0\u5165\u4efb\u52a1\u5217\u8868";
      const swallow = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === "function") {
          ev.stopImmediatePropagation();
        }
      };
      btn.addEventListener("pointerdown", swallow, true);
      btn.addEventListener("mousedown", swallow, true);
      btn.addEventListener("mouseup", swallow, true);
      btn.addEventListener("contextmenu", swallow, true);
      btn.addEventListener("click", async (ev) => {
        swallow(ev);
        await handleNodeQueueButtonClick(nodeEl, btn);
      });
      nodeEl.appendChild(btn);
    }
    if (!runtime.nodeRenameBootstrapped) {
      runtime.nodeRenameBootstrapped = true;
    }
  }

  function trackAutoRenameCandidate(nodeEl) {
    if (!ENABLE_AUTO_RENAME_ON_NODE_CREATE || !nodeEl) return;
    const nodeId = getNodeId(nodeEl);
    if (!nodeId) return;
    if (!runtime.nodeRenameBootstrapped) {
      runtime.knownModelNodeIds.add(nodeId);
      return;
    }
    if (runtime.knownModelNodeIds.has(nodeId)) return;
    runtime.knownModelNodeIds.add(nodeId);
    queueAutoRenameByNodeId(nodeId);
  }

  function queueAutoRenameByNodeId(nodeId) {
    const id = String(nodeId || "").trim();
    if (!id) return;
    runtime.autoRenameQueue.add(id);
    if (runtime.autoRenameTimer) return;
    runtime.autoRenameTimer = setTimeout(() => {
      runtime.autoRenameTimer = null;
      runAutoRenameQueue().catch((err) => {
        console.warn("[RunwayQueue] auto rename queue failed", err);
      });
    }, 220);
  }

  async function runAutoRenameQueue() {
    if (runtime.autoRenameBusy) return;
    runtime.autoRenameBusy = true;
    try {
      while (runtime.autoRenameQueue.size > 0) {
        const first = runtime.autoRenameQueue.values().next();
        if (!first || first.done) break;
        const nodeId = String(first.value || "").trim();
        runtime.autoRenameQueue.delete(nodeId);
        if (!nodeId) continue;
        const nodeEl = findNodeElement({ nodeId, name: "" });
        if (!nodeEl || !isVisible(nodeEl)) continue;
        const nodeText = `${getNodeName(nodeEl)} ${(nodeEl.innerText || "").trim()}`.toLowerCase();
        if (!isModelTaskNode(nodeEl, nodeText)) continue;
        await autoRenameNodeByModelSequence(nodeEl);
        await sleep(80);
      }
    } finally {
      runtime.autoRenameBusy = false;
      if (runtime.autoRenameQueue.size > 0 && !runtime.autoRenameTimer) {
        runtime.autoRenameTimer = setTimeout(() => {
          runtime.autoRenameTimer = null;
          runAutoRenameQueue().catch((err) => {
            console.warn("[RunwayQueue] auto rename queue failed", err);
          });
        }, 220);
      }
    }
  }

  async function handleNodeQueueButtonClick(nodeEl, btn) {
    if (!nodeEl) return;
    const nodeId = getNodeId(nodeEl);
    if (!nodeId) {
      log("\u8282\u70b9\u6392\u961f\u5931\u8d25\uff1a\u672a\u8bc6\u522b\u8282\u70b9ID\u3002");
      return;
    }
    if (btn) btn.disabled = true;
    const modelInfo = detectModelInfoFromNode(nodeEl, getNodeName(nodeEl));
    const node = {
      nodeId,
      name: getNodeName(nodeEl),
      modelName: modelInfo.modelName,
      modelKind: modelInfo.modelKind
    };

    const gid = resolveAddTargetGroupId();
    const existingSameGroupTask = state.tasks.find(
      (task) => task && task.nodeId === nodeId && task.groupId === gid && isOwnedByCurrentWindow(task)
    );
    if (existingSameGroupTask) {
      const changed = increaseTaskRepeatTarget(existingSameGroupTask, 1);
      persistState();
      renderTaskList();
      if (btn) {
        const oldText = btn.textContent;
        btn.textContent = changed ? "\u6b21\u6570+1" : "\u5df2\u8fbe\u4e0a\u9650";
        setTimeout(() => {
          btn.textContent = oldText;
          btn.disabled = false;
        }, 800);
      }
      const repeat = getTaskRepeatInfo(existingSameGroupTask);
      if (changed) {
        log(`\u8282\u70b9\u6392\u961f\uff1a${existingSameGroupTask.name} \u5728 ${getGroupName(gid)} \u7684\u751f\u6210\u6b21\u6570\u5df2\u589e\u52a0\u5230 ${repeat.target}\u3002`);
      } else {
        log(`\u8282\u70b9\u6392\u961f\uff1a${existingSameGroupTask.name} \u5728 ${getGroupName(gid)} \u7684\u751f\u6210\u6b21\u6570\u5df2\u8fbe\u4e0a\u9650 ${MAX_REPEAT_COUNT}\u3002`);
      }
      return;
    }

    const existingOwnedTask = state.tasks.find((task) => task && task.nodeId === nodeId && isOwnedByCurrentWindow(task));
    if (existingOwnedTask) {
      const changed = increaseTaskRepeatTarget(existingOwnedTask, 1);
      persistState();
      renderTaskList();
      if (btn) {
        const oldText = btn.textContent;
        btn.textContent = changed ? "\u6b21\u6570+1" : "\u5df2\u8fbe\u4e0a\u9650";
        setTimeout(() => {
          btn.textContent = oldText;
          btn.disabled = false;
        }, 800);
      }
      const repeat = getTaskRepeatInfo(existingOwnedTask);
      const taskGroupName = getGroupName(existingOwnedTask.groupId);
      if (changed) {
        log(`\u8282\u70b9\u6392\u961f\uff1a${existingOwnedTask.name} \u5df2\u5728 ${taskGroupName}\uff0c\u751f\u6210\u6b21\u6570\u589e\u52a0\u5230 ${repeat.target}\u3002`);
      } else {
        log(`\u8282\u70b9\u6392\u961f\uff1a${existingOwnedTask.name} \u5728 ${taskGroupName} \u7684\u751f\u6210\u6b21\u6570\u5df2\u8fbe\u4e0a\u9650 ${MAX_REPEAT_COUNT}\u3002`);
      }
      return;
    }

    const added = addTasks([node], { groupId: gid, allowCrossGroupDuplicate: false, askCrossGroupDuplicate: false });
    renderTaskList();
    if (added > 0) {
      scrollTaskListToLatest();
      if (btn) {
        const oldText = btn.textContent;
        btn.textContent = "\u5df2\u52a0\u5165";
        setTimeout(() => {
          btn.textContent = oldText;
          btn.disabled = false;
        }, 800);
      }
      log(`\u8282\u70b9\u6392\u961f\uff1a\u5df2\u52a0\u5165 ${node.name} \u5230 ${getGroupName(gid)}\u3002`);
      return;
    }
    if (btn) btn.disabled = false;
    log(`\u8282\u70b9\u6392\u961f\uff1a${node.name} \u5df2\u5728\u4efb\u52a1\u5217\u8868\uff08\u5f53\u524d\u7ec4\u6216\u5176\u4ed6\u7ec4\uff09\u3002`);
  }

  function increaseTaskRepeatTarget(task, delta) {
    if (!task) return false;
    const step = Math.max(1, Math.floor(Number(delta) || 1));
    const prev = getTaskRepeatInfo(task);
    const nextTarget = clampInt(prev.target + step, prev.target, 1, MAX_REPEAT_COUNT);
    if (nextTarget <= prev.target) return false;
    task.repeatTarget = nextTarget;
    task.repeatDone = Math.min(prev.done, nextTarget);
    if (task.status === STATUS.COMPLETED && task.repeatDone < nextTarget) {
      task.enabled = true;
      prepareTaskForFreshRun(task, false);
    }
    return true;
  }

  async function autoRenameNodeByModelSequence(nodeEl) {
    if (!nodeEl) return "";
    const nodeId = getNodeId(nodeEl);
    if (!nodeId) return "";
    if (runtime.renamingNodeIds && runtime.renamingNodeIds.has(nodeId)) return "";
    runtime.renamingNodeIds.add(nodeId);

    try {
      const mappedName = getStoredNodeRename(nodeId);
      if (mappedName) {
        const currentName = getNodeName(nodeEl);
        if (currentName === mappedName) return mappedName;
        const renamed = await renameNodeThroughMenu(nodeEl, mappedName);
        if (renamed) return mappedName;
        return "";
      }

      const currentName = getNodeName(nodeEl);
      const modelInfo = detectModelInfoFromNode(nodeEl, currentName);
      const baseName = buildAutoNodeRenameBase(modelInfo.modelName, currentName);
      const seq = reserveNextNodeRenameSeq();
      const nextName = `${baseName}_${formatNodeRenameSeq(seq)}`;
      const renamed = await renameNodeThroughMenu(nodeEl, nextName);
      if (!renamed) {
        log(`节点自动命名未生效：目标 ${nextName}（可继续排队，不影响任务执行）`);
        return "";
      }

      setStoredNodeRename(nodeId, nextName);
      log(`\u8282\u70b9\u81ea\u52a8\u547d\u540d\uff1a${currentName} -> ${nextName}`);
      return nextName;
    } finally {
      runtime.renamingNodeIds.delete(nodeId);
    }
  }

  function buildAutoNodeRenameBase(modelName, fallbackName) {
    let base = normalizeModelName(modelName || "");
    if (!base || base === "\u672a\u8bc6\u522b\u6a21\u578b" || base === "\u6a21\u578b\u8bc6\u522b\u4e2d") {
      base = normalizeModelName(fallbackName || "");
    }
    if (!base || base === "\u672a\u547d\u540d\u8282\u70b9") base = "Model";
    base = base.replace(/\s+/g, "");
    base = base.replace(/[\\/:*?"<>|]/g, "_");
    base = base.replace(/_+/g, "_").replace(/^_+|_+$/g, "");
    return base || "Model";
  }

  function formatNodeRenameSeq(seq) {
    const n = Math.max(1, Math.floor(Number(seq) || 1));
    return String(n);
  }

  async function renameSelectedNodesByOrder() {
    if (runtime.isRunning) {
      log("\u961f\u5217\u8fd0\u884c\u4e2d\uff0c\u8bf7\u5148\u505c\u6b62\u540e\u518d\u6279\u91cf\u91cd\u547d\u540d\u3002");
      return;
    }
    const selectedNodes = getSelectedModelNodeElementsInTopDownOrder();
    if (!selectedNodes.length) {
      log("\u6279\u91cf\u91cd\u547d\u540d\uff1a\u672a\u53d1\u73b0\u6846\u9009\u7684\u6a21\u578b\u8282\u70b9\u3002");
      return;
    }

    let success = 0;
    let failed = 0;
    const isBatchMode = selectedNodes.length > 1;
    let batchSeq = 1;
    for (const nodeEl of selectedNodes) {
      if (!nodeEl || !isVisible(nodeEl)) {
        failed += 1;
        continue;
      }
      const nodeId = getNodeId(nodeEl);
      if (!nodeId) {
        failed += 1;
        continue;
      }
      const currentName = getNodeName(nodeEl);
      const modelInfo = detectModelInfoFromNode(nodeEl, currentName);
      const baseName = buildAutoNodeRenameBase(modelInfo.modelName, currentName);
      const nextName = isBatchMode
        ? `${baseName}_${formatNodeRenameSeqBatch(batchSeq)}`
        : `${baseName}_${formatNodeRenameSeq(reserveNextNodeRenameSeq())}`;
      const renamed = await renameNodeThroughMenu(nodeEl, nextName);
      if (!renamed) {
        failed += 1;
        continue;
      }
      setStoredNodeRename(nodeId, nextName);
      applyNodeNameToOwnedTasks(nodeId, nextName);
      success += 1;
      if (isBatchMode) batchSeq += 1;
      await sleep(80);
    }

    if (success > 0) {
      persistState();
      scheduleSharedStatePublish(true);
      renderTaskList();
    }
    log(`\u6279\u91cf\u91cd\u547d\u540d\u5b8c\u6210\uff1a\u6210\u529f ${success} \u4e2a\uff0c\u5931\u8d25 ${failed} \u4e2a\u3002`);
  }

  function formatNodeRenameSeqBatch(seq) {
    const n = Math.max(1, Math.floor(Number(seq) || 1));
    return String(n).padStart(2, "0");
  }

  function getSelectedModelNodeElementsInTopDownOrder() {
    const nodes = Array.from(document.querySelectorAll(".react-flow__node"));
    const result = [];
    const seen = new Set();
    for (const nodeEl of nodes) {
      if (!nodeEl || !isVisible(nodeEl) || !isNodeSelected(nodeEl)) continue;
      const nodeId = getNodeId(nodeEl);
      if (!nodeId || seen.has(nodeId)) continue;
      const name = getNodeName(nodeEl);
      const text = `${name} ${(nodeEl.innerText || "").trim()}`.toLowerCase();
      if (!isModelTaskNode(nodeEl, text)) continue;
      const rect = nodeEl.getBoundingClientRect();
      result.push({
        nodeId,
        nodeEl,
        top: Number.isFinite(rect.top) ? rect.top : 0,
        left: Number.isFinite(rect.left) ? rect.left : 0
      });
      seen.add(nodeId);
    }

    result.sort((a, b) => {
      if (Math.abs(a.top - b.top) > 1) return a.top - b.top;
      if (Math.abs(a.left - b.left) > 1) return a.left - b.left;
      return a.nodeId.localeCompare(b.nodeId);
    });
    return result.map((item) => item.nodeEl);
  }

  function applyNodeNameToOwnedTasks(nodeId, nextName) {
    const id = String(nodeId || "").trim();
    if (!id) return;
    for (const task of state.tasks) {
      if (!task || task.nodeId !== id) continue;
      if (!isOwnedByCurrentWindow(task)) continue;
      task.name = buildWorkflowTaskNameFromNodeName(nextName || "", task.pageLabel || getCurrentPageLabel());
    }
  }

  function reserveNextNodeRenameSeq() {
    const next = clampInt(state.nextNodeRenameSeq, 1, 1, 999999);
    state.nextNodeRenameSeq = Math.min(999999, next + 1);
    persistState();
    return next;
  }

  function getStoredNodeRename(nodeId) {
    const key = String(nodeId || "").trim();
    if (!key) return "";
    const map = state.nodeRenameMap && typeof state.nodeRenameMap === "object" ? state.nodeRenameMap : {};
    const value = map[key];
    return typeof value === "string" ? value.trim() : "";
  }

  function setStoredNodeRename(nodeId, name) {
    const key = String(nodeId || "").trim();
    const value = String(name || "").trim();
    if (!key || !value) return;
    if (!state.nodeRenameMap || typeof state.nodeRenameMap !== "object") {
      state.nodeRenameMap = {};
    }
    state.nodeRenameMap[key] = value;
    persistState();
  }

  async function renameNodeThroughMenu(nodeEl, nextName) {
    if (!nodeEl) return false;
    const targetName = normalizeModelName(nextName || "");
    if (!targetName) return false;
    if (getNodeName(nodeEl) === targetName) return true;

    const menuBtn = findNodeMenuButton(nodeEl);
    if (!menuBtn || isControlDisabled(menuBtn)) return false;

    closeAnyOpenMenu();
    await sleep(40);
    menuBtn.click();
    const editItem = await waitForEditNameMenuItem(450);
    if (!editItem) {
      closeAnyOpenMenu();
      return false;
    }
    editItem.click();
    await sleep(80);

    const editor = await waitForNodeNameEditor(nodeEl, 1400);
    if (!editor) {
      closeAnyOpenMenu();
      return false;
    }
    setEditorTextValue(editor, targetName);
    submitNodeRename(editor);
    let applied = await waitForNodeRenameApplied(nodeEl, targetName, 900);
    if (!applied) {
      // Fallback: some dialogs require explicit confirm after value commit.
      submitNodeRename(editor);
      applied = await waitForNodeRenameApplied(nodeEl, targetName, 900);
    }
    closeAnyOpenMenu();
    await sleep(60);
    return applied;
  }

  async function waitForEditNameMenuItem(timeoutMs) {
    const deadline = Date.now() + Math.max(120, Number(timeoutMs || 0));
    while (Date.now() < deadline) {
      const item = findEditNameMenuItem();
      if (item) return item;
      await sleep(40);
    }
    return null;
  }

  function findEditNameMenuItem() {
    const candidates = Array.from(
      document.querySelectorAll("[role='menuitem'], [data-radix-collection-item], button, [role='button']")
    );
    let best = null;
    let bestScore = -1;
    for (const el of candidates) {
      if (!isVisible(el) || isControlDisabled(el)) continue;
      const text = String(el.textContent || "").trim().toLowerCase();
      if (!text) continue;
      if (!containsAny(text, ["edit name", "\u7f16\u8f91\u540d\u79f0", "\u7f16\u8f91\u540d", "\u91cd\u547d\u540d"])) continue;
      let score = 0;
      if (el.closest && el.closest("[role='menu'],[data-radix-menu-content],[class*='menu']")) score += 3;
      if (text === "edit name") score += 2;
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 18) score += 1;
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  async function waitForNodeNameEditor(nodeEl, timeoutMs) {
    const deadline = Date.now() + Math.max(150, Number(timeoutMs || 0));
    while (Date.now() < deadline) {
      const focused = getFocusedEditableElement();
      if (focused) return focused;
      const editor = findNodeNameEditor(nodeEl);
      if (editor) return editor;
      await sleep(40);
    }
    return null;
  }

  function getFocusedEditableElement() {
    const el = document.activeElement;
    if (!el || !isVisible(el)) return null;
    if (typeof el.value === "string" || el.isContentEditable) return el;
    const role = String(el.getAttribute && el.getAttribute("role") ? el.getAttribute("role") : "").toLowerCase();
    if (role === "textbox") return el;
    return null;
  }

  function findNodeNameEditor(nodeEl) {
    const nodeRect = nodeEl && nodeEl.getBoundingClientRect ? nodeEl.getBoundingClientRect() : null;
    const selector =
      "input[type='text'],textarea,[contenteditable='true'],[contenteditable=''],[role='textbox'],[data-lexical-editor='true']";
    const candidates = Array.from(document.querySelectorAll(selector)).filter((el) => isVisible(el));
    if (!candidates.length) return null;

    let best = null;
    let bestScore = -Infinity;
    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      let score = 0;
      const editDialog = findEditNameDialog();
      if (editDialog && editDialog.contains(el)) score += 10;
      if (nodeRect) {
        const dx = Math.abs(rect.left - nodeRect.left);
        const dy = Math.abs(rect.top - nodeRect.top);
        score -= dx * 0.03 + dy * 0.03;
        if (rect.top >= nodeRect.top - 40 && rect.top <= nodeRect.top + 120) score += 6;
      }
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") score += 3;
      if (String(el.getAttribute("aria-label") || "").toLowerCase().includes("name")) score += 2;
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  function setEditorTextValue(editor, text) {
    if (!editor) return;
    const value = String(text || "");
    editor.focus();
    if (typeof editor.value === "string") {
      try {
        editor.select();
      } catch (err) {}
      setNativeTextInputValue(editor, value);
      try {
        editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: value, inputType: "insertText" }));
      } catch (err) {
        editor.dispatchEvent(new Event("input", { bubbles: true }));
      }
      editor.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }
    if (editor.isContentEditable) {
      editor.textContent = value;
      try {
        editor.dispatchEvent(new InputEvent("input", { bubbles: true, data: value, inputType: "insertText" }));
      } catch (err) {
        editor.dispatchEvent(new Event("input", { bubbles: true }));
      }
      editor.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  function setNativeTextInputValue(el, value) {
    try {
      const proto = Object.getPrototypeOf(el);
      const desc = proto ? Object.getOwnPropertyDescriptor(proto, "value") : null;
      const setter = desc && typeof desc.set === "function" ? desc.set : null;
      if (setter) {
        setter.call(el, value);
        return;
      }
    } catch (err) {}
    el.value = value;
  }

  function submitNodeRename(editor) {
    if (!editor) return;
    const dialog = findEditNameDialog();
    if (dialog) {
      const confirmBtn = findRenameConfirmButton(dialog);
      if (confirmBtn && !isControlDisabled(confirmBtn)) {
        confirmBtn.click();
        return;
      }
    }
    const globalConfirm = findRenameConfirmButton(document);
    if (globalConfirm && !isControlDisabled(globalConfirm)) {
      globalConfirm.click();
      return;
    }
    submitEditorEnter(editor);
  }

  async function waitForNodeRenameApplied(nodeEl, targetName, timeoutMs) {
    const deadline = Date.now() + Math.max(200, Number(timeoutMs || 0));
    while (Date.now() < deadline) {
      if (getNodeName(nodeEl) === targetName) return true;
      await sleep(40);
    }
    return getNodeName(nodeEl) === targetName;
  }

  function findEditNameDialog() {
    const selector = [
      "[role='dialog']",
      "[aria-modal='true']",
      "[data-radix-dialog-content]",
      "[class*='dialog']",
      "[class*='modal']"
    ].join(",");
    const dialogs = Array.from(document.querySelectorAll(selector)).filter((el) => isVisible(el));
    let best = null;
    let bestScore = -1;
    for (const el of dialogs) {
      const text = String(el.innerText || "").toLowerCase();
      if (!containsAny(text, ["edit name", "\u7f16\u8f91\u540d\u79f0", "\u91cd\u547d\u540d"])) continue;
      let score = 0;
      if (el.getAttribute("role") === "dialog") score += 3;
      if (containsAny(text, ["confirm", "\u786e\u8ba4", "cancel", "\u53d6\u6d88"])) score += 2;
      const rect = el.getBoundingClientRect();
      if (rect.width > 220 && rect.height > 120) score += 1;
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  function findRenameConfirmButton(dialog) {
    if (!dialog || !dialog.querySelectorAll) return null;
    const buttons = Array.from(dialog.querySelectorAll("button,[role='button']")).filter((el) => isVisible(el));
    let best = null;
    let bestScore = -1;
    for (const el of buttons) {
      const text = String(el.textContent || "").trim().toLowerCase();
      if (!text) continue;
      if (!containsAny(text, ["confirm", "save", "done", "ok", "\u786e\u8ba4", "\u4fdd\u5b58", "\u5b8c\u6210"])) continue;
      let score = 0;
      if (text === "confirm" || text === "\u786e\u8ba4") score += 3;
      if (String(el.getAttribute("class") || "").toLowerCase().includes("primary")) score += 2;
      if (!isControlDisabled(el)) score += 1;
      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  function submitEditorEnter(editor) {
    if (!editor) return;
    const init = { key: "Enter", code: "Enter", bubbles: true, cancelable: true };
    editor.dispatchEvent(new KeyboardEvent("keydown", init));
    editor.dispatchEvent(new KeyboardEvent("keypress", init));
    editor.dispatchEvent(new KeyboardEvent("keyup", init));
    if (typeof editor.blur === "function") editor.blur();
  }

  function bindRuntimeMessageEvents() {
    if (!chrome || !chrome.runtime || !chrome.runtime.onMessage) return;
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message || message.type !== "RUNWAY_QUEUE_FOCUS_NODE") return;
      const payload = message.payload || {};
      const nodeId = typeof payload.nodeId === "string" ? payload.nodeId.trim() : "";
      const name = typeof payload.name === "string" ? payload.name : "";
      if (!nodeId) {
        sendResponse({ ok: false, error: "invalid nodeId" });
        return;
      }
      focusTaskNodeWithZoom({ nodeId, name: name || `\u8282\u70b9_${nodeId.slice(0, 8)}` })
        .then((ok) => {
          sendResponse(ok ? { ok: true } : { ok: false, error: "node not found" });
        })
        .catch((err) => {
          sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
        });
      return true;
    });
  }

  function requestStableTabIdentity() {
    return new Promise((resolve) => {
      try {
        if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
          resolve({ ok: false, tabId: null, windowId: null });
          return;
        }
        chrome.runtime.sendMessage({ type: "RUNWAY_QUEUE_GET_TAB_ID" }, (response) => {
          const err = chrome.runtime && chrome.runtime.lastError;
          if (err) {
            resolve({ ok: false, tabId: null, windowId: null });
            return;
          }
          resolve(response && typeof response === "object" ? response : { ok: false, tabId: null, windowId: null });
        });
      } catch (err) {
        resolve({ ok: false, tabId: null, windowId: null });
      }
    });
  }

  async function hydrateStableInstanceId() {
    const identity = await requestStableTabIdentity();
    if (!identity || !identity.ok || !Number.isFinite(identity.tabId)) {
      runtime.instanceAliases.add(String(runtime.instanceId || "").trim());
      return;
    }
    const stableId = `tab-${identity.tabId}`;
    runtime.instanceAliases.add(String(runtime.instanceId || "").trim());
    if (stableId === runtime.instanceId) return;
    runtime.instanceId = stableId;
    runtime.instanceAliases.add(stableId);
  }

  function restoreState() {
    try {
      const localStateKey = getLocalStateStorageKey();
      let raw = localStorage.getItem(localStateKey);
      if (!raw) {
        const migrated = localStorage.getItem(getLegacyMigrationFlagKey()) === "1";
        if (!migrated) {
          const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY) || localStorage.getItem(STORAGE_KEY_BASE);
          if (legacyRaw) {
            const migratedRaw = buildMigratedInitialStateRaw(legacyRaw);
            if (migratedRaw) {
              raw = migratedRaw;
              localStorage.setItem(localStateKey, migratedRaw);
            }
          }
          localStorage.setItem(getLegacyMigrationFlagKey(), "1");
        }
      }
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;

      state.tasks = Array.isArray(parsed.tasks) ? parsed.tasks.map(normalizeTask).filter(Boolean) : [];
      state.taskGroups = Array.isArray(parsed.taskGroups)
        ? parsed.taskGroups
            .map(normalizeGroup)
            .filter(Boolean)
            .sort(compareTaskGroupByCreationOrder)
        : [];
      state.nextGroupSeq = clampInt(parsed.nextGroupSeq, 2, 2, 9999);
      state.nextNodeRenameSeq = clampInt(parsed.nextNodeRenameSeq, 1, 1, 999999);
      state.nodeRenameMap = normalizeNodeRenameMap(parsed.nodeRenameMap);
      state.autoDownload = Boolean(parsed.autoDownload);
      state.downloadSubfolder = sanitizeFolderInput(
        String(parsed.downloadSubfolder || "").trim() === "RunwayOutputs" ? "" : parsed.downloadSubfolder || ""
      );
      state.outputPathDisplay = String(parsed.outputPathDisplay || "").trim();
      state.lastAbsoluteOutputPath = String(parsed.lastAbsoluteOutputPath || "").trim();
      state.timeoutSec = toPositiveNumber(parsed.timeoutSec, 180);
      state.runIntervalSec = toPositiveNumber(parsed.runIntervalSec, 2);
      state.maxConcurrency = clampInt(parsed.maxConcurrency, 2, 1, MAX_CONCURRENCY_CAP);
      state.downloadedKeys =
        parsed.downloadedKeys && typeof parsed.downloadedKeys === "object" ? parsed.downloadedKeys : {};
    } catch (err) {
      console.warn("[RunwayQueue] restore failed", err);
    }
    ensureTaskIds();
    ensureGroupIntegrity();
  }

  function buildMigratedInitialStateRaw(legacyRaw) {
    try {
      const parsed = JSON.parse(legacyRaw);
      if (!parsed || typeof parsed !== "object") return "";
      const allTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
      const localTasks = allTasks.filter((task) => {
        if (!task || typeof task !== "object") return false;
        const sourceId = String(task.sourceInstanceId || "").trim();
        const sourceLabel = String(task.sourceWindowLabel || "").trim();
        if (sourceId && sourceId === runtime.instanceId) return true;
        if (sourceLabel.startsWith("\u672c\u7a97\u53e3(")) return true;
        return false;
      });

      const keepGroupIds = new Set(localTasks.map((task) => String(task && task.groupId ? task.groupId : "").trim()).filter(Boolean));
      const allGroups = Array.isArray(parsed.taskGroups) ? parsed.taskGroups : [];
      const localGroups = allGroups.filter((group) => {
        if (!group || typeof group !== "object") return false;
        const gid = String(group.id || "").trim();
        if (gid && keepGroupIds.has(gid)) return true;
        const sourceId = String(group.sourceInstanceId || "").trim();
        const sourceLabel = String(group.sourceWindowLabel || "").trim();
        if (sourceId && sourceId === runtime.instanceId) return true;
        if (sourceLabel.startsWith("\u672c\u7a97\u53e3(")) return true;
        return false;
      });

      const migrated = {
        tasks: localTasks,
        taskGroups: localGroups,
        nextGroupSeq: parsed.nextGroupSeq,
        nextNodeRenameSeq: parsed.nextNodeRenameSeq,
        nodeRenameMap: normalizeNodeRenameMap(parsed.nodeRenameMap),
        autoDownload: parsed.autoDownload,
        downloadSubfolder: parsed.downloadSubfolder,
        outputPathDisplay: parsed.outputPathDisplay,
        lastAbsoluteOutputPath: parsed.lastAbsoluteOutputPath,
        timeoutSec: parsed.timeoutSec,
        runIntervalSec: parsed.runIntervalSec,
        maxConcurrency: parsed.maxConcurrency,
        downloadedKeys: parsed.downloadedKeys && typeof parsed.downloadedKeys === "object" ? parsed.downloadedKeys : {}
      };
      return JSON.stringify(migrated);
    } catch (err) {
      return "";
    }
  }

  function persistState() {
    try {
      localStorage.setItem(getLocalStateStorageKey(), JSON.stringify(state));
    } catch (err) {
      console.warn("[RunwayQueue] persist failed", err);
    }
    scheduleSharedStatePublish();
  }

  function getWorkflowKeyFromLocation() {
    try {
      const path = String(location.pathname || "");
      const match = path.match(/\/ai-tools\/workflows\/([^/?#]+)/i);
      if (match && match[1]) {
        return `workflow:${decodeURIComponent(match[1])}`;
      }
      return `path:${path || "unknown"}`;
    } catch (err) {
      return "workflow:unknown";
    }
  }

  function createRandomInstanceId() {
    return `inst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function createUniqueTaskId() {
    return `${TASK_ID_PREFIX}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function getLocalStateStorageKey() {
    return `${STORAGE_KEY_INSTANCE_PREFIX}${encodeURIComponent(String(runtime.instanceId || "unknown"))}`;
  }

  function getLegacyMigrationFlagKey() {
    return getLegacyMigrationFlagKeyForInstance(runtime.instanceId);
  }

  function getLegacyMigrationFlagKeyForInstance(instanceId) {
    return `${LEGACY_STORAGE_MIGRATED_KEY_BASE}::v2::${encodeURIComponent(String(instanceId || "unknown"))}`;
  }

  function getOrCreateWindowInstanceId() {
    try {
      const existing = String(sessionStorage.getItem(WINDOW_INSTANCE_KEY) || "").trim();
      if (existing) return existing;
      const created = createRandomInstanceId();
      sessionStorage.setItem(WINDOW_INSTANCE_KEY, created);
      return created;
    } catch (err) {
      return createRandomInstanceId();
    }
  }

  function isStableTabInstanceId(instanceId) {
    return /^tab-\d+$/i.test(String(instanceId || "").trim());
  }

  function getCurrentInstanceAliasList() {
    const set = new Set();
    for (const id of runtime.instanceAliases || []) {
      const text = String(id || "").trim();
      if (text) set.add(text);
    }
    const current = String(runtime.instanceId || "").trim();
    if (current) set.add(current);
    return Array.from(set);
  }

  function getTaskIdentityKey(task, overrideGroupId) {
    if (!task || typeof task !== "object") return "";
    const taskId = String(task.taskId || "").trim();
    if (taskId) return `id:${taskId}`;
    return getTaskLegacyIdentityKey(task, overrideGroupId);
  }

  function getTaskLegacyIdentityKey(task, overrideGroupId) {
    if (!task || typeof task !== "object") return "";
    const sourceInstanceId = String(task.sourceInstanceId || "").trim();
    const groupId = String(typeof overrideGroupId === "string" ? overrideGroupId : task.groupId || "").trim();
    const nodeId = String(task.nodeId || "").trim();
    if (!nodeId) return "";
    return `legacy:${sourceInstanceId}|${groupId}|${nodeId}`;
  }

  function hashTextStable(text) {
    const s = String(text || "");
    let hash = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      hash ^= s.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return (hash >>> 0).toString(36);
  }

  function createStableRemoteTaskId(task, overrideGroupId) {
    const legacy = getTaskLegacyIdentityKey(task, overrideGroupId);
    if (!legacy) return "";
    return `${TASK_ID_PREFIX}-r-${hashTextStable(legacy)}`;
  }

  function getInstanceShortId(instanceId) {
    const raw = String(instanceId || "").trim();
    if (!raw) return "unknown";
    return raw.slice(-6);
  }

  function buildWindowLabel(instanceId) {
    const short = getInstanceShortId(instanceId);
    if (instanceId && instanceId === runtime.instanceId) return `\u672c\u7a97\u53e3(${short})`;
    return `\u7a97\u53e3(${short})`;
  }

  function getCurrentPageLabel() {
    const title = String(document && document.title ? document.title : "").trim();
    if (title) return title.slice(0, 120);
    return String(location.pathname || "/").slice(0, 120);
  }

  function getWorkflowLabelFromPageLabel(pageLabel) {
    const raw = String(pageLabel || "").replace(/\s+/g, " ").trim();
    if (!raw) return "\u672a\u547d\u540d";
    const normalized = raw.replace(/\uFF5C/g, "|");
    let head = normalized.split("|")[0].trim();
    if (!head) head = normalized;
    head = head.replace(/^workflow[:\uFF1A]\s*/i, "").trim();
    if (!head) head = normalized;
    return head.slice(0, 30);
  }

  function extractNodeTailSequence(nodeName) {
    const raw = String(nodeName || "").trim();
    if (!raw) return "00";
    const m = raw.match(/(\d+)\s*$/);
    if (!m || !m[1]) return "00";
    const n = Math.max(0, Math.floor(Number(m[1]) || 0));
    return String(n).padStart(2, "0");
  }

  function buildWorkflowTaskNameFromNodeName(nodeName, pageLabel) {
    const workflow = getWorkflowLabelFromPageLabel(
      typeof pageLabel === "string" && pageLabel.trim() ? pageLabel : getCurrentPageLabel()
    );
    const seq = extractNodeTailSequence(nodeName);
    return `${workflow}_${seq}`;
  }

  function buildAutoGroupName(index, pageLabel) {
    const n = Number(index);
    const safeIndex = Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
    const workflowLabel = getWorkflowLabelFromPageLabel(
      typeof pageLabel === "string" && pageLabel.trim() ? pageLabel : getCurrentPageLabel()
    );
    return "\u4efb\u52a1\u7ec4" + safeIndex + "\u00b7\uff08" + workflowLabel + "\uff09";
  }

  function normalizeAutoGroupName(name, fallbackIndex, pageLabel) {
    const raw = String(name || "").trim();
    const m = raw.match(/^\s*\u4efb\u52a1\u7ec4(\d+)(?:\s*\u00b7\s*(.*))?\s*$/);
    if (!m) return raw || buildAutoGroupName(fallbackIndex, pageLabel);
    const parsed = Number(m[1]);
    const idx = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : Math.max(1, Number(fallbackIndex) || 1);
    let suffix = String(m[2] || "").trim();
    if (suffix.startsWith("\u7a97\u53e3")) suffix = suffix.slice(2).trim();
    if ((suffix.startsWith("\uff08") && suffix.endsWith("\uff09")) || (suffix.startsWith("(") && suffix.endsWith(")"))) {
      suffix = suffix.slice(1, -1).trim();
    }
    if (!suffix) suffix = getWorkflowLabelFromPageLabel(pageLabel);
    return buildAutoGroupName(idx, suffix);
  }

  function isLocalSourceInstance(instanceId) {
    const id = String(instanceId || "").trim();
    return Boolean(id) && id === runtime.instanceId;
  }

  function isOwnedByCurrentWindow(entity) {
    if (!entity || typeof entity !== "object") return false;
    const sourceId = String(entity.sourceInstanceId || "").trim();
    if (sourceId && sourceId === runtime.instanceId) return true;
    if (sourceId && runtime.instanceAliases && runtime.instanceAliases.has(sourceId)) return true;
    const label = String(entity.sourceWindowLabel || "").trim();
    if (label.startsWith("\u672c\u7a97\u53e3(")) return true;
    const m = label.match(/[\uFF08(]([^\uFF09)]+)[\uFF09)]/);
    if (m && m[1]) {
      const short = String(m[1]).trim();
      if (short) {
        for (const alias of runtime.instanceAliases || []) {
          if (getInstanceShortId(alias) === short) return true;
        }
      }
    }
    return false;
  }

  function resolveSourceLabel(instanceId, windowLabel) {
    const id = String(instanceId || "").trim();
    if (isLocalSourceInstance(id)) return buildWindowLabel(runtime.instanceId);
    const explicit = String(windowLabel || "").trim();
    if (explicit && !explicit.startsWith("\u672c\u7a97\u53e3(")) return explicit;
    return buildWindowLabel(id);
  }

  function hasChromeStorageLocal() {
    return typeof chrome !== "undefined" && chrome && chrome.storage && chrome.storage.local;
  }

  function normalizeSharedTask(task, fallbackSourceInstanceId, fallbackSourceLabel) {
    const normalized = normalizeTask(task);
    if (!normalized) return null;
    const sourceInstanceId = String(normalized.sourceInstanceId || fallbackSourceInstanceId || "").trim();
    const sourceWindowLabel = resolveSourceLabel(sourceInstanceId, normalized.sourceWindowLabel || fallbackSourceLabel);
    return {
      taskId: String(normalized.taskId || "").trim(),
      nodeId: normalized.nodeId,
      name: normalized.name,
      modelName: normalizeModelName(normalized.modelName || ""),
      modelKind: normalizeModelKind(normalized.modelKind || ""),
      groupId: normalized.groupId,
      sourceInstanceId,
      sourceWindowLabel,
      enabled: normalized.enabled !== false,
      status: normalized.status,
      createdAt: Number(normalized.createdAt || 0),
      pageLabel: String(normalized.pageLabel || ""),
      startedAt: Number(task && task.startedAt ? task.startedAt : normalized.startedAt || 0),
      retryAt: Number(task && task.retryAt ? task.retryAt : 0),
      runDurationSec: Math.max(0, Math.floor(Number(task && task.runDurationSec ? task.runDurationSec : 0))),
      repeatTarget: getTaskRepeatTarget(normalized),
      repeatDone: getTaskRepeatDone(normalized, getTaskRepeatTarget(normalized)),
      lastError: task && typeof task.lastError === "string" ? task.lastError : ""
    };
  }

  function normalizeSharedSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return null;
    const instanceId = typeof snapshot.instanceId === "string" && snapshot.instanceId.trim() ? snapshot.instanceId.trim() : "";
    const windowLabel = resolveSourceLabel(instanceId, snapshot.windowLabel || "");
    const taskGroups = Array.isArray(snapshot.taskGroups)
      ? snapshot.taskGroups
          .map((group) => normalizeGroup({ ...group, sourceInstanceId: group && group.sourceInstanceId ? group.sourceInstanceId : instanceId, sourceWindowLabel: group && group.sourceWindowLabel ? group.sourceWindowLabel : windowLabel }))
          .filter(Boolean)
          .sort(compareTaskGroupByCreationOrder)
      : [];
    const tasks = Array.isArray(snapshot.tasks)
      ? snapshot.tasks
          .map((task) => normalizeSharedTask(task, instanceId, windowLabel))
          .filter(Boolean)
      : [];
    return {
      instanceId,
      windowLabel,
      workflowKey:
        typeof snapshot.workflowKey === "string" && snapshot.workflowKey.trim()
          ? snapshot.workflowKey.trim()
          : runtime.workflowKey,
      snapshotVersion: Number(snapshot.snapshotVersion || 0),
      sourceHref: typeof snapshot.sourceHref === "string" ? snapshot.sourceHref : "",
      updatedAt: Number(snapshot.updatedAt || 0),
      nextGroupSeq: clampInt(snapshot.nextGroupSeq, 2, 2, 9999),
      taskGroups,
      tasks
    };
  }

  function normalizeSharedPoolData(pool) {
    const source = pool && typeof pool === "object" ? pool : {};
    const rawInstances = source.instances && typeof source.instances === "object" ? source.instances : {};
    const instances = {};
    for (const [instanceId, snapshot] of Object.entries(rawInstances)) {
      const normalized = normalizeSharedSnapshot({ ...(snapshot || {}), instanceId });
      if (!normalized || !normalized.instanceId) continue;
      instances[normalized.instanceId] = normalized;
    }
    return {
      version: 1,
      workflowKey: runtime.workflowKey,
      instances
    };
  }

  function getSharedInstanceStorageKey(instanceId) {
    const id = encodeURIComponent(String(instanceId || "").trim());
    return `${SHARED_INSTANCE_KEY_PREFIX}${id}`;
  }

  function parseInstanceIdFromSharedStorageKey(key) {
    const raw = String(key || "");
    if (!raw.startsWith(SHARED_INSTANCE_KEY_PREFIX)) return "";
    const encoded = raw.slice(SHARED_INSTANCE_KEY_PREFIX.length);
    if (!encoded) return "";
    try {
      return decodeURIComponent(encoded);
    } catch (err) {
      return encoded;
    }
  }

  function mergeSnapshotListWithLegacyPool(list, legacyPool) {
    const snapshots = Array.isArray(list) ? list.slice() : [];
    const pool = normalizeSharedPoolData(legacyPool);
    const legacy = Object.values(pool.instances || {}).map((snapshot) => normalizeSharedSnapshot(snapshot)).filter(Boolean);
    if (!legacy.length) return snapshots;
    const seen = new Set(
      snapshots
        .map((snapshot) => String(snapshot && snapshot.instanceId ? snapshot.instanceId : "").trim())
        .filter(Boolean)
    );
    for (const snapshot of legacy) {
      const id = String(snapshot.instanceId || "").trim();
      if (!id || seen.has(id)) continue;
      snapshots.push(snapshot);
      seen.add(id);
    }
    return snapshots;
  }

  function readSharedSnapshotsFromChromeStorage() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(null, (result) => {
          const err = chrome.runtime && chrome.runtime.lastError;
          if (err) {
            console.warn("[RunwayQueue] read shared snapshots failed", err);
            resolve([]);
            return;
          }
          const all = result && typeof result === "object" ? result : {};
          const snapshots = [];
          for (const [key, value] of Object.entries(all)) {
            if (!String(key || "").startsWith(SHARED_INSTANCE_KEY_PREFIX)) continue;
            const instanceId = parseInstanceIdFromSharedStorageKey(key);
            const normalized = normalizeSharedSnapshot({ ...(value || {}), instanceId });
            if (!normalized) continue;
            snapshots.push(normalized);
          }
          const merged = mergeSnapshotListWithLegacyPool(snapshots, all[SHARED_STORAGE_KEY]);
          resolve(merged);
        });
      } catch (err) {
        console.warn("[RunwayQueue] read shared snapshots failed", err);
        resolve([]);
      }
    });
  }

  function readSharedSnapshotsFromLocalStorage() {
    const snapshots = [];
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !String(key).startsWith(SHARED_INSTANCE_KEY_PREFIX)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        let parsed = null;
        try {
          parsed = JSON.parse(raw);
        } catch (err) {
          parsed = null;
        }
        if (!parsed || typeof parsed !== "object") continue;
        const instanceId = parseInstanceIdFromSharedStorageKey(key);
        const normalized = normalizeSharedSnapshot({ ...(parsed || {}), instanceId });
        if (!normalized) continue;
        snapshots.push(normalized);
      }
    } catch (err) {
      console.warn("[RunwayQueue] read shared snapshots fallback failed", err);
    }

    let legacy = null;
    try {
      const rawLegacy = localStorage.getItem(SHARED_STORAGE_KEY);
      legacy = rawLegacy ? JSON.parse(rawLegacy) : null;
    } catch (err) {
      legacy = null;
    }
    return mergeSnapshotListWithLegacyPool(snapshots, legacy);
  }

  function normalizeSharedSnapshotList(list) {
    const now = Date.now();
    const byInstance = new Map();
    const snapshots = Array.isArray(list) ? list : [];
    for (const item of snapshots) {
      const snapshot = normalizeSharedSnapshot(item);
      if (!snapshot || !snapshot.instanceId) continue;
      if (!isStableTabInstanceId(snapshot.instanceId) && snapshot.instanceId !== runtime.instanceId) continue;
      const updatedAt = Number(snapshot.updatedAt || 0);
      if (updatedAt > 0 && now - updatedAt > SHARED_SNAPSHOT_KEEP_MS) continue;
      const prev = byInstance.get(snapshot.instanceId);
      if (!prev || Number(snapshot.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
        byInstance.set(snapshot.instanceId, snapshot);
      }
    }
    return Array.from(byInstance.values()).sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0));
  }

  function readAllSharedSnapshots() {
    const loader = hasChromeStorageLocal() ? readSharedSnapshotsFromChromeStorage() : Promise.resolve(readSharedSnapshotsFromLocalStorage());
    return loader.then((list) => normalizeSharedSnapshotList(list));
  }

  function writeSharedSnapshotForInstance(snapshot) {
    const key = getSharedInstanceStorageKey(snapshot && snapshot.instanceId ? snapshot.instanceId : runtime.instanceId);
    return new Promise((resolve) => {
      if (hasChromeStorageLocal()) {
        try {
          chrome.storage.local.set({ [key]: snapshot }, () => {
            const err = chrome.runtime && chrome.runtime.lastError;
            if (err) console.warn("[RunwayQueue] write shared snapshot failed", err);
            resolve();
          });
          return;
        } catch (err) {
          console.warn("[RunwayQueue] write shared snapshot failed", err);
        }
      }
      try {
        localStorage.setItem(key, JSON.stringify(snapshot));
      } catch (err) {
        console.warn("[RunwayQueue] write shared snapshot fallback failed", err);
      }
      resolve();
    });
  }

  function readRunHandoffSignal() {
    return new Promise((resolve) => {
      if (hasChromeStorageLocal()) {
        try {
          chrome.storage.local.get([RUN_HANDOFF_KEY], (result) => {
            const err = chrome.runtime && chrome.runtime.lastError;
            if (err) {
              console.warn("[RunwayQueue] read handoff failed", err);
              resolve(null);
              return;
            }
            const value = result ? result[RUN_HANDOFF_KEY] : null;
            resolve(value && typeof value === "object" ? value : null);
          });
          return;
        } catch (err) {
          console.warn("[RunwayQueue] read handoff failed", err);
        }
      }
      try {
        const raw = localStorage.getItem(RUN_HANDOFF_KEY);
        if (!raw) {
          resolve(null);
          return;
        }
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === "object" ? parsed : null);
      } catch (err) {
        console.warn("[RunwayQueue] read handoff fallback failed", err);
        resolve(null);
      }
    });
  }

  function writeRunHandoffSignal(signal) {
    return new Promise((resolve) => {
      if (hasChromeStorageLocal()) {
        try {
          chrome.storage.local.set({ [RUN_HANDOFF_KEY]: signal }, () => {
            const err = chrome.runtime && chrome.runtime.lastError;
            if (err) console.warn("[RunwayQueue] write handoff failed", err);
            resolve();
          });
          return;
        } catch (err) {
          console.warn("[RunwayQueue] write handoff failed", err);
        }
      }
      try {
        localStorage.setItem(RUN_HANDOFF_KEY, JSON.stringify(signal));
      } catch (err) {
        console.warn("[RunwayQueue] write handoff fallback failed", err);
      }
      resolve();
    });
  }

  function collectRemotePendingSourceInstances() {
    const targets = new Set();
    for (const task of state.tasks) {
      if (!task || task.enabled === false) continue;
      if (isOwnedByCurrentWindow(task)) continue;
      if (![STATUS.PENDING, STATUS.RETRY_WAIT, STATUS.WAIT_UPSTREAM].includes(String(task.status || ""))) continue;
      const sourceId = String(task.sourceInstanceId || "").trim();
      if (!sourceId) continue;
      targets.add(sourceId);
    }
    return Array.from(targets);
  }

  function hasPendingOwnedTasksForQueue() {
    return state.tasks.some(
      (task) =>
        task &&
        task.enabled !== false &&
        isOwnedByCurrentWindow(task) &&
        [STATUS.PENDING, STATUS.RETRY_WAIT, STATUS.WAIT_UPSTREAM].includes(String(task.status || ""))
    );
  }

  async function dispatchRunHandoffToSources(reason) {
    const targets = collectRemotePendingSourceInstances();
    if (!targets.length) return 0;
    const signal = {
      requestId: `handoff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
      fromInstanceId: runtime.instanceId,
      fromWindowLabel: runtime.windowLabel,
      workflowKey: runtime.workflowKey,
      reason: String(reason || "queue-handoff"),
      targets
    };
    await writeRunHandoffSignal(signal);
    return targets.length;
  }

  async function handleIncomingRunHandoff() {
    const signal = await readRunHandoffSignal();
    if (!signal || typeof signal !== "object") return;
    const requestId = String(signal.requestId || "").trim();
    if (!requestId || requestId === runtime.lastHandledHandoffId) return;
    const targets = Array.isArray(signal.targets) ? signal.targets.map((item) => String(item || "").trim()).filter(Boolean) : [];
    if (!targets.length) return;
    const aliasSet = new Set(getCurrentInstanceAliasList());
    aliasSet.add(String(runtime.instanceId || "").trim());
    const hit = targets.some((id) => aliasSet.has(id));
    if (!hit) return;
    runtime.lastHandledHandoffId = requestId;
    if (runtime.isRunning) return;
    if (!hasPendingOwnedTasksForQueue()) return;
    const fromLabel = String(signal.fromWindowLabel || "").trim() || resolveSourceLabel(String(signal.fromInstanceId || "").trim(), "");
    log(`收到${fromLabel}接力请求，开始运行本窗口任务。`);
    startQueue({ ownedOnly: true, trigger: "handoff" }).catch((err) => {
      log(`接力运行失败：${err && err.message ? err.message : err}`);
    });
  }

  function clearCurrentWindowHistoryStorage() {
    const aliases = getCurrentInstanceAliasList();
    const localStateKeys = aliases.map(
      (id) => `${STORAGE_KEY_INSTANCE_PREFIX}${encodeURIComponent(String(id || "").trim())}`
    );
    const legacyFlags = aliases.map((id) => getLegacyMigrationFlagKeyForInstance(id));
    const sharedKeys = aliases.map((id) => getSharedInstanceStorageKey(id));

    try {
      for (const key of localStateKeys) {
        localStorage.removeItem(key);
      }
      for (const key of legacyFlags) {
        localStorage.setItem(key, "1");
      }
      for (const key of sharedKeys) {
        localStorage.removeItem(key);
      }
      localStorage.removeItem(LEGACY_STORAGE_KEY);

      const legacyRaw = localStorage.getItem(SHARED_STORAGE_KEY);
      if (legacyRaw) {
        const parsed = normalizeSharedPoolData(JSON.parse(legacyRaw));
        const instances = { ...(parsed.instances || {}) };
        let changed = false;
        for (const id of aliases) {
          if (instances[id]) {
            delete instances[id];
            changed = true;
          }
        }
        if (changed) {
          localStorage.setItem(
            SHARED_STORAGE_KEY,
            JSON.stringify({
              version: 1,
              workflowKey: runtime.workflowKey,
              instances
            })
          );
        }
      }
    } catch (err) {
      console.warn("[RunwayQueue] clear history local fallback failed", err);
    }

    return new Promise((resolve) => {
      if (!hasChromeStorageLocal()) {
        resolve();
        return;
      }
      try {
        chrome.storage.local.remove([...sharedKeys], () => {
          const err = chrome.runtime && chrome.runtime.lastError;
          if (err) {
            console.warn("[RunwayQueue] clear history shared keys failed", err);
          }
          try {
            chrome.storage.local.get([SHARED_STORAGE_KEY], (result) => {
              const getErr = chrome.runtime && chrome.runtime.lastError;
              if (getErr) {
                console.warn("[RunwayQueue] clear history shared pool read failed", getErr);
                resolve();
                return;
              }
              const parsed = normalizeSharedPoolData(result ? result[SHARED_STORAGE_KEY] : null);
              const instances = { ...(parsed.instances || {}) };
              let changed = false;
              for (const id of aliases) {
                if (instances[id]) {
                  delete instances[id];
                  changed = true;
                }
              }
              if (!changed) {
                resolve();
                return;
              }
              chrome.storage.local.set(
                {
                  [SHARED_STORAGE_KEY]: {
                    version: 1,
                    workflowKey: runtime.workflowKey,
                    instances
                  }
                },
                () => {
                  const setErr = chrome.runtime && chrome.runtime.lastError;
                  if (setErr) {
                    console.warn("[RunwayQueue] clear history shared pool write failed", setErr);
                  }
                  resolve();
                }
              );
            });
          } catch (poolErr) {
            console.warn("[RunwayQueue] clear history shared pool failed", poolErr);
            resolve();
          }
        });
      } catch (err) {
        console.warn("[RunwayQueue] clear history shared failed", err);
        resolve();
      }
    });
  }

  function readSharedPoolFromStorage() {
    return new Promise((resolve) => {
      if (hasChromeStorageLocal()) {
        try {
          chrome.storage.local.get([SHARED_STORAGE_KEY], (result) => {
            const err = chrome.runtime && chrome.runtime.lastError;
            if (err) {
              console.warn("[RunwayQueue] read shared failed", err);
              resolve(normalizeSharedPoolData(null));
              return;
            }
            resolve(normalizeSharedPoolData(result ? result[SHARED_STORAGE_KEY] : null));
          });
          return;
        } catch (err) {
          console.warn("[RunwayQueue] read shared failed", err);
        }
      }

      try {
        const raw = localStorage.getItem(SHARED_STORAGE_KEY);
        if (!raw) {
          resolve(normalizeSharedPoolData(null));
          return;
        }
        resolve(normalizeSharedPoolData(JSON.parse(raw)));
      } catch (err) {
        console.warn("[RunwayQueue] read shared fallback failed", err);
        resolve(normalizeSharedPoolData(null));
      }
    });
  }

  function writeSharedPoolToStorage(pool) {
    const normalized = normalizeSharedPoolData(pool);
    return new Promise((resolve) => {
      if (hasChromeStorageLocal()) {
        try {
          chrome.storage.local.set({ [SHARED_STORAGE_KEY]: normalized }, () => {
            const err = chrome.runtime && chrome.runtime.lastError;
            if (err) {
              console.warn("[RunwayQueue] write shared failed", err);
            }
            resolve();
          });
          return;
        } catch (err) {
          console.warn("[RunwayQueue] write shared failed", err);
        }
      }

      try {
        localStorage.setItem(SHARED_STORAGE_KEY, JSON.stringify(normalized));
      } catch (err) {
        console.warn("[RunwayQueue] write shared fallback failed", err);
      }
      resolve();
    });
  }

  function createShareableStateSnapshot() {
    ensureGroupIntegrity();
    ensureTaskIds();
    const localTasks = state.tasks.filter((task) => task && isOwnedByCurrentWindow(task));
    const localGroupIds = new Set(localTasks.map((task) => String(task.groupId || "").trim()).filter(Boolean));
    const localGroups = state.taskGroups
      .filter((group) => {
        if (!group) return false;
        if (localGroupIds.has(group.id)) return true;
        return isOwnedByCurrentWindow(group);
      })
      .map((group) => normalizeGroup(group))
      .filter(Boolean)
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

    return {
      instanceId: runtime.instanceId,
      windowLabel: runtime.windowLabel,
      workflowKey: runtime.workflowKey,
      snapshotVersion: SHARED_SNAPSHOT_VERSION,
      sourceHref: location.href,
      updatedAt: Date.now(),
      nextGroupSeq: clampInt(state.nextGroupSeq, 2, 2, 9999),
      taskGroups: localGroups,
      tasks: localTasks.map((task) => normalizeSharedTask(task, runtime.instanceId, runtime.windowLabel)).filter(Boolean)
    };
  }

  function buildSharedSnapshotFingerprint(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return "";
    return JSON.stringify({
      workflowKey: snapshot.workflowKey || "",
      nextGroupSeq: snapshot.nextGroupSeq || 2,
      taskGroups: snapshot.taskGroups || [],
      tasks: snapshot.tasks || []
    });
  }

  function pruneSharedSnapshots(instances) {
    const source = instances && typeof instances === "object" ? instances : {};
    const now = Date.now();
    const keepMs = 7 * 24 * 60 * 60 * 1000;
    const maxCount = 20;
    const entries = Object.entries(source)
      .map(([id, snapshot]) => [id, normalizeSharedSnapshot({ ...(snapshot || {}), instanceId: id })])
      .filter(([, snapshot]) => snapshot && snapshot.instanceId)
      .sort((a, b) => Number((b[1] && b[1].updatedAt) || 0) - Number((a[1] && a[1].updatedAt) || 0));

    const next = {};
    let kept = 0;
    for (const [id, snapshot] of entries) {
      const age = now - Number(snapshot.updatedAt || 0);
      const forceKeep = id === runtime.instanceId;
      if (!forceKeep && age > keepMs && kept >= maxCount) continue;
      if (!forceKeep && kept >= maxCount) continue;
      next[id] = snapshot;
      kept += 1;
    }
    if (!next[runtime.instanceId] && source[runtime.instanceId]) {
      const mine = normalizeSharedSnapshot({ ...(source[runtime.instanceId] || {}), instanceId: runtime.instanceId });
      if (mine) next[runtime.instanceId] = mine;
    }
    return next;
  }

  function scheduleSharedStatePublish(immediate) {
    if (runtime.sharedPublishTimer) {
      clearTimeout(runtime.sharedPublishTimer);
      runtime.sharedPublishTimer = null;
    }
    if (immediate) {
      publishSharedStateNow();
      return;
    }
    runtime.sharedPublishTimer = setTimeout(() => {
      runtime.sharedPublishTimer = null;
      publishSharedStateNow();
    }, 250);
  }

  async function publishSharedStateNow() {
    const snapshot = createShareableStateSnapshot();
    const fingerprint = buildSharedSnapshotFingerprint(snapshot);
    if (fingerprint && fingerprint === runtime.sharedLastFingerprint && !runtime.sharedPublishAgain) {
      return;
    }
    runtime.sharedLastFingerprint = fingerprint;

    if (runtime.sharedPublishInFlight) {
      runtime.sharedPublishAgain = true;
      return;
    }
    runtime.sharedPublishInFlight = true;
    try {
      await writeSharedSnapshotForInstance(snapshot);
    } catch (err) {
      console.warn("[RunwayQueue] publish shared failed", err);
    } finally {
      runtime.sharedPublishInFlight = false;
      if (runtime.sharedPublishAgain) {
        runtime.sharedPublishAgain = false;
        scheduleSharedStatePublish(true);
      }
    }
  }

  function bindCrossWindowSyncEvents() {
    window.addEventListener("storage", (event) => {
      const key = event && event.key ? String(event.key) : "";
      if (!key) return;
      if (key !== SHARED_STORAGE_KEY && key !== RUN_HANDOFF_KEY && !key.startsWith(SHARED_INSTANCE_KEY_PREFIX)) return;
      notifyRemoteChanges();
      if (key === RUN_HANDOFF_KEY) {
        handleIncomingRunHandoff().catch((err) => {
          console.warn("[RunwayQueue] handle handoff(storage) failed", err);
        });
      }
    });

    if (typeof chrome !== "undefined" && chrome && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (!changes || typeof changes !== "object") return;
        const changedKeys = Object.keys(changes);
        const hit = changedKeys.some(
          (key) =>
            key === SHARED_STORAGE_KEY ||
            key === RUN_HANDOFF_KEY ||
            String(key || "").startsWith(SHARED_INSTANCE_KEY_PREFIX)
        );
        if (!hit) return;
        notifyRemoteChanges();
        if (changedKeys.includes(RUN_HANDOFF_KEY)) {
          handleIncomingRunHandoff().catch((err) => {
            console.warn("[RunwayQueue] handle handoff(chrome storage) failed", err);
          });
        }
      });
    }

    handleIncomingRunHandoff().catch((err) => {
      console.warn("[RunwayQueue] handle handoff(init) failed", err);
    });
  }

  function buildRemoteSharedFingerprint(snapshots) {
    const list = Array.isArray(snapshots) ? snapshots : [];
    const remote = list
      .filter(
        (snapshot) =>
          snapshot &&
          snapshot.instanceId &&
          snapshot.instanceId !== runtime.instanceId &&
          Number(snapshot.snapshotVersion || 0) >= SHARED_SNAPSHOT_VERSION
      )
      .map((snapshot) => ({
        instanceId: snapshot.instanceId,
        updatedAt: Number(snapshot.updatedAt || 0),
        groupCount: Array.isArray(snapshot.taskGroups) ? snapshot.taskGroups.length : 0,
        taskCount: Array.isArray(snapshot.tasks) ? snapshot.tasks.length : 0
      }))
      .sort((a, b) => {
        if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
        return String(a.instanceId).localeCompare(String(b.instanceId));
      });
    return JSON.stringify(remote);
  }

  function notifyRemoteChanges() {
    readAllSharedSnapshots()
      .then((snapshots) => {
        const remoteFingerprint = buildRemoteSharedFingerprint(snapshots);
        if (remoteFingerprint === runtime.sharedRemoteFingerprint) return;
        runtime.sharedRemoteFingerprint = remoteFingerprint;
        scheduleAutoRemoteSync();
      })
      .catch((err) => {
        console.warn("[RunwayQueue] notify remote changes failed", err);
      });
  }

  function scheduleAutoRemoteSync() {
    if (runtime.remoteSyncTimer) {
      clearTimeout(runtime.remoteSyncTimer);
      runtime.remoteSyncTimer = null;
    }
    runtime.remoteSyncTimer = setTimeout(() => {
      runtime.remoteSyncTimer = null;
      runAutoRemoteSync();
    }, 200);
  }

  async function runAutoRemoteSync() {
    if (runtime.remoteSyncInFlight) {
      runtime.remoteSyncAgain = true;
      return;
    }
    runtime.remoteSyncInFlight = true;
    try {
      const sharedMerge = await mergeTasksFromSharedPool();
      if (sharedMerge && sharedMerge.changed) {
        renderTaskList();
        runtime.sharedDirtyHintShown = false;
        log(
          `\u5df2\u81ea\u52a8\u540c\u6b65\u5176\u5b83\u7a97\u53e3\u72b6\u6001\uff1a${sharedMerge.windowCount || 0} \u4e2a\u7a97\u53e3\uff0c\u8fdc\u7aef\u4efb\u52a1 ${sharedMerge.remoteTaskTotal || 0} \u4e2a\u3002`
        );
      }
    } catch (err) {
      console.warn("[RunwayQueue] auto remote sync failed", err);
    } finally {
      runtime.remoteSyncInFlight = false;
      if (runtime.remoteSyncAgain) {
        runtime.remoteSyncAgain = false;
        scheduleAutoRemoteSync();
      }
    }
  }

  function createPanel() {
    const panel = document.createElement("section");
    panel.id = "runway-queue-overlay";
    panel.innerHTML = `
      <header id="runway-queue-header">
        <div class="rq-header-copy">
          <div id="runway-queue-title">Runway \u6279\u91cf\u961f\u5217</div>
          <div class="rq-header-subtitle">\u8bc6\u522b\u3001\u6392\u961f\u3001\u81ea\u52a8\u4e0b\u8f7d</div>
        </div>
        <button id="runway-queue-mini-btn" type="button">\u6536\u8d77</button>
      </header>
      <div id="runway-queue-body">
        <section class="rq-panel-section rq-panel-section-soft">
          <div class="rq-section-head">
            <div class="rq-section-title">\u5feb\u6377\u64cd\u4f5c</div>
          </div>
          <div class="rq-quick-grid">
            <button id="rq-btn-detect" class="rq-btn" type="button">\u8bc6\u522b\u5168\u90e8</button>
            <button id="rq-btn-selected" class="rq-btn" type="button">\u52a0\u5165\u6846\u9009</button>
            <button id="rq-btn-new-group" class="rq-btn" type="button">\u65b0\u5efa\u4efb\u52a1\u7ec4</button>
            <button id="rq-btn-clear" class="rq-btn rq-btn-danger" type="button">\u6e05\u7a7a\u5217\u8868</button>
          </div>
        </section>

        <section class="rq-panel-section">
          <div class="rq-section-head">
            <div class="rq-section-title">\u8fd0\u884c\u8bbe\u7f6e</div>
          </div>
          <div class="rq-settings-grid">
            <label class="rq-check-wrap rq-check-card">
              <input id="rq-auto-download" type="checkbox" />
              <span>\u81ea\u52a8\u4e0b\u8f7d</span>
            </label>
            <div class="rq-download-row">
              <input id="rq-output-folder" type="text" placeholder="\u8f93\u51fa\u76ee\u5f55\uff08\u53ef\u624b\u52a8\u8f93\u5165\u5b8c\u6574\u8def\u5f84\uff09" />
              <button id="rq-select-dir-btn" class="rq-btn" type="button">\u9009\u62e9\u76ee\u5f55</button>
              <button id="rq-open-dir-btn" class="rq-btn" type="button">\u6253\u5f00</button>
            </div>
            <div id="rq-dir-tip" class="rq-dir-tip"></div>
            <div class="rq-number-grid">
              <label class="rq-field rq-field-stack">
                <span>\u8d85\u65f6(\u79d2)</span>
                <input id="rq-timeout-sec" type="number" min="20" step="5" />
              </label>
              <label class="rq-field rq-field-stack">
                <span>\u95f4\u9694(\u79d2)</span>
                <input id="rq-interval-sec" type="number" min="1" step="1" />
              </label>
              <label class="rq-field rq-field-stack">
                <span>\u5e76\u53d1</span>
                <input id="rq-concurrency" type="number" min="1" max="${MAX_CONCURRENCY_CAP}" step="1" />
              </label>
            </div>
          </div>
        </section>

        <section class="rq-panel-section rq-panel-section-fill">
          <div class="rq-section-head rq-section-head-tight">
            <div class="rq-section-title">\u4efb\u52a1\u5217\u8868</div>
          </div>
          <div id="rq-tasks-wrap">
            <div id="rq-task-tools">
              <button id="rq-btn-check-all" class="rq-btn" type="button">\u5168\u9009</button>
              <button id="rq-btn-uncheck-all" class="rq-btn" type="button">\u53d6\u6d88\u5168\u9009</button>
              <button id="rq-btn-rename-selected" class="rq-btn" type="button">\u91cd\u547d\u540d</button>
              <div class="rq-task-tools-spacer" aria-hidden="true"></div>
              <button id="rq-btn-refresh" class="rq-btn" type="button">\u540c\u6b65\u7a97\u53e3\u4efb\u52a1</button>
            </div>
            <div id="rq-task-list"></div>
          </div>
        </section>

        <div class="rq-footer-actions">
          <button id="rq-btn-start" class="rq-btn rq-btn-primary" type="button">\u5f00\u59cb\u8fd0\u884c</button>
          <button id="rq-btn-stop" class="rq-btn" type="button" disabled>\u505c\u6b62</button>
        </div>

        <div id="rq-log"></div>
        <div id="rq-foot-note">\u81ea\u52a8\u68c0\u6d4b\u72b6\u6001\uff0c\u652f\u6301 30 \u79d2\u91cd\u8bd5\u3002\u5df2\u5b8c\u6210\u6216\u5f02\u5e38\u7684\u4efb\u52a1\u4f1a\u81ea\u52a8\u53d6\u6d88\u52fe\u9009\u3002</div>
      </div>
    `;
    document.documentElement.appendChild(panel);

    refs.panel = panel;
    refs.header = panel.querySelector("#runway-queue-header");
    refs.minBtn = panel.querySelector("#runway-queue-mini-btn");
    refs.detectBtn = panel.querySelector("#rq-btn-detect");
    refs.refreshBtn = panel.querySelector("#rq-btn-refresh");
    refs.selectedBtn = panel.querySelector("#rq-btn-selected");
    refs.newGroupBtn = panel.querySelector("#rq-btn-new-group");
    refs.clearBtn = panel.querySelector("#rq-btn-clear");
    refs.checkAllBtn = panel.querySelector("#rq-btn-check-all");
    refs.uncheckAllBtn = panel.querySelector("#rq-btn-uncheck-all");
    refs.renameSelectedBtn = panel.querySelector("#rq-btn-rename-selected");
    refs.autoDownload = panel.querySelector("#rq-auto-download");
    refs.outputFolder = panel.querySelector("#rq-output-folder");
    refs.selectDirBtn = panel.querySelector("#rq-select-dir-btn");
    refs.openDirBtn = panel.querySelector("#rq-open-dir-btn");
    refs.dirTip = panel.querySelector("#rq-dir-tip");
    refs.timeoutSec = panel.querySelector("#rq-timeout-sec");
    refs.intervalSec = panel.querySelector("#rq-interval-sec");
    refs.concurrency = panel.querySelector("#rq-concurrency");
    refs.taskList = panel.querySelector("#rq-task-list");
    refs.startBtn = panel.querySelector("#rq-btn-start");
    refs.stopBtn = panel.querySelector("#rq-btn-stop");
    refs.log = panel.querySelector("#rq-log");

    makeDraggable(refs.panel, refs.header);
    createGroupPickerModal();
  }

  function bindEvents() {
    const MINI_DBLCLICK_GUARD_MS = 320;
    let lastMinimizeAt = 0;

    const minimizePanel = () => {
      const rect = refs.panel.getBoundingClientRect();
      runtime.miniRestoreRect = {
        right: Number(rect.right || 0),
        top: Number(rect.top || 0)
      };
      refs.panel.classList.add("rq-mini");
      requestAnimationFrame(() => {
        const miniRect = refs.panel.getBoundingClientRect();
        const miniWidth = Number(miniRect.width || 86);
        const miniHeight = Number(miniRect.height || 86);
        const anchorRight = runtime.miniRestoreRect ? Number(runtime.miniRestoreRect.right || 0) : Number(rect.right || 0);
        const anchorTop = runtime.miniRestoreRect ? Number(runtime.miniRestoreRect.top || 0) : Number(rect.top || 0);
        const maxLeft = Math.max(0, window.innerWidth - miniWidth);
        const maxTop = Math.max(0, window.innerHeight - miniHeight);
        const left = Math.min(maxLeft, Math.max(0, anchorRight - miniWidth));
        const top = Math.min(maxTop, Math.max(0, anchorTop + MINI_POSITION_OFFSET_Y));
        refs.panel.style.left = `${left}px`;
        refs.panel.style.top = `${top}px`;
        refs.panel.style.bottom = "auto";
        refs.panel.style.right = "auto";
      });
      refreshMiniButtonLabel();
    };

    const restorePanel = () => {
      const miniRect = refs.panel.getBoundingClientRect();
      refs.panel.classList.remove("rq-mini");
      requestAnimationFrame(() => {
        const expandedRect = refs.panel.getBoundingClientRect();
        const expandedWidth = Number(expandedRect.width || 560);
        const expandedHeight = Number(expandedRect.height || 360);
        const anchorRight = runtime.miniRestoreRect ? Number(runtime.miniRestoreRect.right || 0) : Number(miniRect.right || 0);
        const anchorTop = runtime.miniRestoreRect ? Number(runtime.miniRestoreRect.top || 0) : Number(miniRect.top || 0);
        const maxLeft = Math.max(0, window.innerWidth - expandedWidth);
        const maxTop = Math.max(0, window.innerHeight - expandedHeight);
        const left = Math.min(maxLeft, Math.max(0, anchorRight - expandedWidth));
        const top = Math.min(maxTop, Math.max(0, anchorTop));
        refs.panel.style.left = `${left}px`;
        refs.panel.style.top = `${top}px`;
        refs.panel.style.bottom = "auto";
        refs.panel.style.right = "auto";
      });
      refreshMiniButtonLabel();
    };

    refs.minBtn.addEventListener("click", (ev) => {
      const isMini = refs.panel.classList.contains("rq-mini");
      if (isMini) {
        // Minimized mode: single click is no-op, so dragging won't accidentally open.
        ev.preventDefault();
        return;
      }
      minimizePanel();
      lastMinimizeAt = Date.now();
    });

    refs.minBtn.addEventListener("dblclick", (ev) => {
      const isMini = refs.panel.classList.contains("rq-mini");
      if (!isMini) return;
      ev.preventDefault();
      if (Date.now() - lastMinimizeAt < MINI_DBLCLICK_GUARD_MS) return;
      restorePanel();
    });

    refs.detectBtn.addEventListener("click", () => {
      const nodes = discoverNodes({ selectedOnly: false, strictModelOnly: true });
      handleAddNodesFromSource(nodes, "\u81ea\u52a8\u8bc6\u522b", nodes.length);
    });

    refs.refreshBtn.addEventListener("click", () => {
      refreshTasksFromCanvas().catch((err) => {
        log(`\u5237\u65b0\u4efb\u52a1\u5931\u8d25\uff1a${err && err.message ? err.message : err}`);
      });
    });

    refs.selectedBtn.addEventListener("click", () => {
      const nodes = discoverNodes({ selectedOnly: true, strictModelOnly: true });
      handleAddNodesFromSource(nodes, "\u6846\u9009\u8bc6\u522b", nodes.length);
    });

    refs.newGroupBtn.addEventListener("click", async () => {
      await syncTaskGroupsBeforeCreateGroup();
      const group = createTaskGroup();
      runtime.appendGroupId = group.id;
      persistState();
      renderTaskList();
      log(`\u5df2\u521b\u5efa ${group.name}\u3002`);
    });

    refs.checkAllBtn.addEventListener("click", () => {
      if (runtime.isRunning) {
        log("\u961f\u5217\u8fd0\u884c\u4e2d\uff0c\u6682\u65f6\u4e0d\u53ef\u4fee\u6539\u52fe\u9009\u3002");
        return;
      }
      let touched = 0;
      for (const task of state.tasks) {
        if (!isOwnedByCurrentWindow(task)) continue;
        task.enabled = true;
        if (task.status === STATUS.COMPLETED || task.status === STATUS.ERROR || task.status === STATUS.TEXT_TOO_LONG) {
          prepareTaskForFreshRun(task, true);
        }
        touched += 1;
      }
      persistState();
      renderTaskList();
      log(`\u5df2\u5168\u9009\u672c\u7a97\u53e3\u4efb\u52a1 ${touched} \u4e2a\u3002`);
    });

    refs.uncheckAllBtn.addEventListener("click", () => {
      if (runtime.isRunning) {
        log("\u961f\u5217\u8fd0\u884c\u4e2d\uff0c\u6682\u65f6\u4e0d\u53ef\u4fee\u6539\u52fe\u9009\u3002");
        return;
      }
      let touched = 0;
      for (const task of state.tasks) {
        if (!isOwnedByCurrentWindow(task)) continue;
        task.enabled = false;
        touched += 1;
      }
      persistState();
      renderTaskList();
      log(`\u5df2\u5168\u4e0d\u9009\u672c\u7a97\u53e3\u4efb\u52a1 ${touched} \u4e2a\u3002`);
    });

    refs.renameSelectedBtn.addEventListener("click", () => {
      renameSelectedNodesByOrder().catch((err) => {
        log(`\u6279\u91cf\u91cd\u547d\u540d\u5931\u8d25\uff1a${err && err.message ? err.message : err}`);
      });
    });

    refs.clearBtn.addEventListener("click", () => {
      if (runtime.isRunning) {
        const before = state.tasks.length;
        state.tasks = state.tasks.filter(
          (task) => !isOwnedByCurrentWindow(task) || task.status === STATUS.RUNNING
        );
        if (state.tasks.length) {
          cleanupGroups();
        } else {
          clearAllTaskGroups();
        }
        persistState();
        scheduleSharedStatePublish(true);
        renderTaskList();
        log(`\u961f\u5217\u8fd0\u884c\u4e2d\uff0c\u5df2\u6e05\u7a7a\u975e\u8fd0\u884c\u4efb\u52a1 ${Math.max(0, before - state.tasks.length)} \u4e2a\uff0c\u4fdd\u7559\u8fd0\u884c\u4e2d ${state.tasks.length} \u4e2a\u3002`);
        return;
      }
      const beforeAll = state.tasks.length;
      const beforeLocal = state.tasks.filter((task) => isOwnedByCurrentWindow(task)).length;
      state.tasks = state.tasks.filter((task) => !isOwnedByCurrentWindow(task));
      state.taskGroups = state.taskGroups.filter((group) => !isOwnedByCurrentWindow(group));
      if (beforeLocal === 0 && beforeAll > 0) {
        state.tasks = [];
        state.taskGroups = [];
      }
      if (!state.tasks.length) {
        clearAllTaskGroups();
      } else {
        cleanupGroups();
      }
      runtime.sharedLastFingerprint = "";
      runtime.sharedRemoteFingerprint = "";
      runtime.sharedDirtyHintShown = false;
      persistState();
      scheduleSharedStatePublish(true);
      clearCurrentWindowHistoryStorage()
        .then(() => {
          log("\u5df2\u6e05\u7406\u672c\u7a97\u53e3\u4efb\u52a1\u5386\u53f2\u5b58\u50a8\u3002");
        })
        .catch((err) => {
          console.warn("[RunwayQueue] clear history failed", err);
        });
      renderTaskList();
      if (beforeLocal === 0 && beforeAll > 0) {
        log(`\u672a\u8bc6\u522b\u51fa\u672c\u7a97\u53e3\u5f52\u5c5e\u4efb\u52a1\uff0c\u5df2\u6e05\u7a7a\u5f53\u524d\u5217\u8868\u7f13\u5b58 ${beforeAll} \u4e2a\u3002`);
      } else {
        log(`\u5df2\u6e05\u7a7a\u672c\u7a97\u53e3\u4efb\u52a1 ${beforeLocal} \u4e2a\uff0c\u5df2\u4fdd\u7559\u8de8\u7a97\u53e3\u540c\u6b65\u4efb\u52a1\u3002`);
      }
    });

    refs.autoDownload.addEventListener("change", () => {
      state.autoDownload = refs.autoDownload.checked;
      refs.outputFolder.disabled = !state.autoDownload;
      refs.selectDirBtn.disabled = !state.autoDownload;
      refs.openDirBtn.disabled = !state.autoDownload;
      persistState();
      refreshOutputPathField();
      log(state.autoDownload ? "\u5df2\u5f00\u542f\u81ea\u52a8\u4e0b\u8f7d\u3002" : "\u5df2\u5173\u95ed\u81ea\u52a8\u4e0b\u8f7d\u3002");
    });

    const syncOutputPathDisplay = () => {
      state.outputPathDisplay = parseOutputPathInput(refs.outputFolder.value);
      if (isLikelyAbsolutePath(state.outputPathDisplay)) {
        state.lastAbsoluteOutputPath = state.outputPathDisplay;
      }
      state.downloadSubfolder = "";
      persistState();
      refreshDirTip();
    };
    refs.outputFolder.addEventListener("input", syncOutputPathDisplay);
    refs.outputFolder.addEventListener("change", () => {
      syncOutputPathDisplay();
      refreshOutputPathField();
    });

    refs.selectDirBtn.addEventListener("click", chooseOutputDirectory);
    refs.openDirBtn.addEventListener("click", openOutputDirectory);

    refs.timeoutSec.addEventListener("change", () => {
      state.timeoutSec = toPositiveNumber(refs.timeoutSec.value, 180);
      refs.timeoutSec.value = String(state.timeoutSec);
      persistState();
    });

    refs.intervalSec.addEventListener("change", () => {
      state.runIntervalSec = toPositiveNumber(refs.intervalSec.value, 2);
      refs.intervalSec.value = String(state.runIntervalSec);
      persistState();
    });

    refs.concurrency.addEventListener("change", () => {
      state.maxConcurrency = clampInt(refs.concurrency.value, 2, 1, MAX_CONCURRENCY_CAP);
      refs.concurrency.value = String(state.maxConcurrency);
      persistState();
      log(`\u5e76\u53d1\u4efb\u52a1\u6570\u5df2\u8bbe\u4e3a ${state.maxConcurrency}\u3002`);
    });

    refs.startBtn.addEventListener("click", startQueue);
    refs.stopBtn.addEventListener("click", () => {
      runtime.stopRequested = true;
      log("\u5df2\u53d1\u9001\u505c\u6b62\u6307\u4ee4\u3002");
    });

    refs.groupPickerCloseBtn.addEventListener("click", closeGroupPickerModal);
    refs.groupPickerCancelBtn.addEventListener("click", closeGroupPickerModal);
    refs.groupPickerNewGroupBtn.addEventListener("click", () => {
      createGroupFromPickerModal().catch((err) => {
        log(`\u65b0\u5efa\u4efb\u52a1\u7ec4\u5931\u8d25\uff1a${err && err.message ? err.message : err}`);
      });
    });
    refs.groupPickerAddBtn.addEventListener("click", confirmAddToSelectedGroup);
    refs.groupPickerRemoveDupBtn.addEventListener("click", removeDuplicatesForSelectedGroup);

  }

  function renderAll() {
    refs.autoDownload.checked = state.autoDownload;
    refreshOutputPathField();
    refs.outputFolder.disabled = !state.autoDownload;
    refs.selectDirBtn.disabled = !state.autoDownload;
    refs.openDirBtn.disabled = !state.autoDownload;
    refs.timeoutSec.value = String(state.timeoutSec);
    refs.intervalSec.value = String(state.runIntervalSec);
    refs.concurrency.value = String(state.maxConcurrency || 2);
    refreshDirTip();
    renderRunButtons();
    renderTaskList();
    refreshMiniButtonLabel();
    updateStatusTicking();
  }

  function refreshMiniButtonLabel() {
    const mini = refs.panel.classList.contains("rq-mini");
    refs.minBtn.textContent = mini ? "Run" : "\u6536\u8d77";
    refs.minBtn.title = mini ? "\u5c55\u5f00" : "\u6536\u8d77";
    refs.minBtn.setAttribute("aria-label", mini ? "\u5c55\u5f00\u7a97\u53e3" : "\u6536\u8d77\u7a97\u53e3");
  }

  function refreshDirTip() {
    if (!refs.dirTip) return;
    refs.dirTip.textContent = `\u5f53\u524d\u8f93\u51fa\u5b8c\u6574\u8def\u5f84\uff1a${buildOutputPathDisplay()}`;
  }

  function renderRunButtons() {
    refs.startBtn.disabled = runtime.isRunning;
    refs.stopBtn.disabled = !runtime.isRunning;
    refs.checkAllBtn.disabled = runtime.isRunning;
    refs.uncheckAllBtn.disabled = runtime.isRunning;
    refs.renameSelectedBtn.disabled = runtime.isRunning;
    refs.newGroupBtn.disabled = false;
  }

  function renderTaskList() {
    ensureGroupIntegrity();
    const prevScrollTop = refs.taskList ? Number(refs.taskList.scrollTop || 0) : 0;
    refs.taskList.innerHTML = "";
    const grouped = getGroupedTasksForRender();
    if (!grouped.length) {
      const empty = document.createElement("div");
      empty.className = "rq-task-item";
      empty.textContent =
        "\u6682\u65e0\u4efb\u52a1\u3002\u8bf7\u70b9\u51fb\u201c\u81ea\u52a8\u8bc6\u522b\u4efb\u52a1\u201d\u6216\u201c\u83b7\u53d6\u6846\u9009\u4efb\u52a1\u201d\u3002";
      refs.taskList.appendChild(empty);
      updateStatusTicking();
      return;
    }

    let globalIndex = 1;

    grouped.forEach((group) => {
      const groupWrap = document.createElement("section");
      groupWrap.className = "rq-group-block";

      const groupHead = document.createElement("div");
      groupHead.className = "rq-group-head";
      const runningCount = group.tasks.filter((t) => t.status === STATUS.RUNNING).length;
      const groupTitle = document.createElement("span");
      groupTitle.className = "rq-group-head-title";
      groupTitle.textContent =
        `${group.name}` + (runningCount > 0 ? `  \u00b7  \u8fd0\u884c\u4e2d ${runningCount} \u4e2a` : "");

      const headActions = document.createElement("div");
      headActions.className = "rq-group-head-actions";
      const delGroupBtn = document.createElement("button");
      delGroupBtn.type = "button";
      delGroupBtn.className = "rq-btn rq-btn-danger rq-group-del-btn";
      delGroupBtn.textContent = "\u5220\u9664\u7ec4";
      const canDeleteGroup = isOwnedByCurrentWindow(group);
      delGroupBtn.disabled = runtime.isRunning || !canDeleteGroup;
      if (!canDeleteGroup) {
        delGroupBtn.title = "\u8be5\u4efb\u52a1\u7ec4\u6765\u81ea\u5176\u5b83\u7a97\u53e3\uff0c\u8bf7\u5728\u6765\u6e90\u7a97\u53e3\u5220\u9664";
      }
      delGroupBtn.addEventListener("click", () => {
        if (runtime.isRunning) {
          log("\u961f\u5217\u8fd0\u884c\u4e2d\uff0c\u6682\u65f6\u4e0d\u53ef\u5220\u9664\u4efb\u52a1\u7ec4\u3002");
          return;
        }
        if (!canDeleteGroup) {
          log("\u8be5\u4efb\u52a1\u7ec4\u6765\u81ea\u5176\u5b83\u7a97\u53e3\uff0c\u8bf7\u5728\u6765\u6e90\u7a97\u53e3\u4fee\u6539\u3002");
          return;
        }
        const ok = window.confirm(`\u786e\u8ba4\u5220\u9664 ${group.name} \u5417\uff1f\u8be5\u7ec4\u5185\u4efb\u52a1\u4f1a\u4e00\u5e76\u5220\u9664\u3002`);
        if (!ok) return;
        const result = deleteTaskGroup(group.id);
        if (!result.removedGroup) {
          log(`\u5220\u9664\u4efb\u52a1\u7ec4\u5931\u8d25\uff1a${group.name}`);
          return;
        }
        renderTaskList();
        log(`\u5df2\u5220\u9664 ${result.groupName}\uff0c\u5e76\u79fb\u9664 ${result.removedTasks} \u4e2a\u4efb\u52a1\u3002`);
      });
      headActions.appendChild(delGroupBtn);

      groupHead.appendChild(groupTitle);
      groupHead.appendChild(headActions);
      groupWrap.appendChild(groupHead);

      group.tasks.forEach((task) => {
        const row = document.createElement("div");
        row.className = "rq-task-item";

        const left = document.createElement("div");
        left.className = "rq-task-left";

        const checkWrap = document.createElement("label");
        checkWrap.className = "rq-task-check";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = task.enabled !== false;
        const canEditTask = isOwnedByCurrentWindow(task);
        checkbox.disabled = runtime.isRunning || !canEditTask;
        if (!canEditTask) {
          checkbox.title = "\u8de8\u7a97\u53e3\u540c\u6b65\u4efb\u52a1\u4ec5\u53ef\u67e5\u770b";
        }
        checkbox.addEventListener("change", () => {
          if (!canEditTask) return;
          task.enabled = checkbox.checked;
          if (
            task.enabled &&
            (task.status === STATUS.COMPLETED || task.status === STATUS.ERROR || task.status === STATUS.TEXT_TOO_LONG)
          ) {
            prepareTaskForFreshRun(task, true);
          }
          persistState();
          renderTaskList();
        });
        checkWrap.appendChild(checkbox);
        left.appendChild(checkWrap);

        const info = document.createElement("div");
        const taskName = document.createElement("div");
        taskName.className = "rq-task-name";
        taskName.textContent = `${globalIndex}. ${task.name}`;
        globalIndex += 1;
        const meta = document.createElement("div");
        meta.className = "rq-task-meta";
        const taskSourceLabel = resolveSourceLabel(task.sourceInstanceId || "", task.sourceWindowLabel || "");
        const pageLabel = String(task.pageLabel || "").trim();
        const modelLabel = getTaskModelDisplayLabel(task);
        meta.textContent = pageLabel
          ? `${modelLabel}  \u00b7  \u6765\u6e90: ${taskSourceLabel}  \u00b7  \u9875\u9762: ${pageLabel}`
          : `${modelLabel}  \u00b7  \u6765\u6e90: ${taskSourceLabel}`;
        info.appendChild(taskName);
        info.appendChild(meta);
        left.appendChild(info);

        const right = document.createElement("div");
        right.className = "rq-task-actions";

        const focusBtn = document.createElement("button");
        focusBtn.type = "button";
        focusBtn.className = "rq-node-focus-btn";
        focusBtn.innerHTML = `
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4"></path>
            <circle cx="12" cy="12" r="2.2"></circle>
          </svg>
        `;
        focusBtn.title = "\u5b9a\u4f4d\u8282\u70b9\u5e76\u5c45\u4e2d\u653e\u5927";
        focusBtn.setAttribute("aria-label", "\u5b9a\u4f4d\u8282\u70b9\u5e76\u5c45\u4e2d\u653e\u5927");
        focusBtn.addEventListener("click", async () => {
          const ok = await focusTaskNodeWithWindowSwitch(task);
          if (!ok) {
            log(`\u672a\u627e\u5230\u8282\u70b9\uff0c\u65e0\u6cd5\u5b9a\u4f4d\uff1a${task.name}`);
          }
        });
        right.appendChild(focusBtn);

        const status = document.createElement("span");
        status.className = `rq-status rq-status-${task.status || STATUS.PENDING}`;
        status.textContent = getDisplayStatus(task);
        right.appendChild(status);

        const repeatWrap = document.createElement("label");
        repeatWrap.className = "rq-repeat-wrap";
        const repeatInput = document.createElement("input");
        repeatInput.type = "number";
        repeatInput.className = "rq-repeat-input";
        repeatInput.min = "1";
        repeatInput.max = String(MAX_REPEAT_COUNT);
        repeatInput.step = "1";
        repeatInput.value = String(getTaskRepeatTarget(task));
        repeatInput.disabled = runtime.isRunning || !canEditTask;
        if (!canEditTask) {
          repeatInput.title = "\u8de8\u7a97\u53e3\u540c\u6b65\u4efb\u52a1\u4ec5\u53ef\u67e5\u770b";
        }
        repeatWrap.title = "\u91cd\u590d\u751f\u6210\u6b21\u6570";
        repeatInput.addEventListener("change", () => {
          if (!canEditTask) return;
          const nextTarget = clampInt(repeatInput.value, getTaskRepeatTarget(task), 1, MAX_REPEAT_COUNT);
          const prev = getTaskRepeatInfo(task);
          task.repeatTarget = nextTarget;
          task.repeatDone = Math.min(prev.done, nextTarget);
          if (task.status === STATUS.COMPLETED && task.repeatDone < nextTarget) {
            task.enabled = true;
            prepareTaskForFreshRun(task, false);
          } else if (task.status !== STATUS.COMPLETED && task.repeatDone >= nextTarget) {
            freezeTaskRunDuration(task);
            task.status = STATUS.COMPLETED;
            task.enabled = false;
            task.retryAt = 0;
            task.startedAt = 0;
            task.runFirstAcceptedAt = 0;
            task.repeatDone = nextTarget;
          }
          persistState();
          renderTaskList();
          const now = getTaskRepeatInfo(task);
          log(`\u5df2\u8bbe\u7f6e\u91cd\u590d\u6b21\u6570\uff1a${task.name} (${now.done}/${now.target})`);
        });
        repeatWrap.appendChild(repeatInput);
        right.appendChild(repeatWrap);

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "rq-btn";
        delBtn.style.marginLeft = "8px";
        delBtn.textContent = "\u5220\u9664";
        const canDeleteTask = isOwnedByCurrentWindow(task);
        delBtn.disabled = runtime.isRunning || !canDeleteTask;
        if (!canDeleteTask) {
          delBtn.title = "\u8be5\u4efb\u52a1\u6765\u81ea\u5176\u5b83\u7a97\u53e3\uff0c\u8bf7\u5728\u6765\u6e90\u7a97\u53e3\u5220\u9664";
        }
        delBtn.addEventListener("click", () => {
          if (runtime.isRunning) return;
          if (!canDeleteTask) {
            log("\u8be5\u4efb\u52a1\u6765\u81ea\u5176\u5b83\u7a97\u53e3\uff0c\u8bf7\u5728\u6765\u6e90\u7a97\u53e3\u4fee\u6539\u3002");
            return;
          }
          state.tasks = state.tasks.filter((t) => t !== task);
          cleanupGroups();
          persistState();
          renderTaskList();
        });
        right.appendChild(delBtn);

        row.appendChild(left);
        row.appendChild(right);
        groupWrap.appendChild(row);
      });

      if (!group.tasks.length) {
        const emptyTask = document.createElement("div");
        emptyTask.className = "rq-task-item";
        emptyTask.textContent = "\u8be5\u4efb\u52a1\u7ec4\u6682\u65e0\u4efb\u52a1";
        groupWrap.appendChild(emptyTask);
      }

      refs.taskList.appendChild(groupWrap);
    });
    if (refs.taskList) {
      refs.taskList.scrollTop = Math.min(prevScrollTop, refs.taskList.scrollHeight);
    }
    scheduleModelInfoResolve(false);
    updateStatusTicking();
  }

  function hasDynamicStatusTasks() {
    const now = Date.now();
    return state.tasks.some((task) => {
      if (!task || task.enabled === false) return false;
      const status = String(task.status || "");
      if (status === STATUS.RUNNING) return true;
      if (status === STATUS.RETRY_WAIT || status === STATUS.WAIT_UPSTREAM) {
        return Number(task.retryAt || 0) > now;
      }
      return false;
    });
  }

  function reconcileIdleRunningTasks() {
    if (runtime.isRunning) return false;
    let changed = false;
    for (const task of state.tasks) {
      if (!task || task.status !== STATUS.RUNNING) continue;
      if (!isOwnedByCurrentWindow(task)) continue;

      const nodeEl = findNodeElement(task);
      if (!nodeEl) continue;

      const stateByNode = detectNodeRunState(task, nodeEl, { includeGlobalToast: true });
      if (stateByNode === STATUS.RUNNING) continue;

      const runBtn = findRunButtonForTask(task, nodeEl);
      const startedAt = Number(task.startedAt || 0);
      const elapsed = startedAt > 0
        ? Math.max(0, Date.now() - startedAt)
        : Math.max(0, Math.floor(Number(task.runDurationSec || 0)) * 1000);
      const stableDone = Boolean(
        runBtn &&
        !isControlDisabled(runBtn) &&
        !hasRunAcceptanceSignal(nodeEl) &&
        elapsed >= Math.max(12000, state.runIntervalSec * 2000)
      );

      if (stateByNode === STATUS.COMPLETED || stableDone) {
        if (!task.runAccepted) task.runAccepted = true;
        if (!task.runFirstAcceptedAt) {
          task.runFirstAcceptedAt = startedAt || Date.now() - Math.max(15000, elapsed);
        }
        if (shouldConfirmCompleted(task, nodeEl, elapsed) || stableDone) {
          setTaskCompleted(task);
          changed = true;
        }
        continue;
      }

      if (stateByNode === STATUS.RETRY_WAIT) {
        setTaskQueued(task, "too many tasks running", THROTTLE_RECHECK_MS);
        changed = true;
        continue;
      }

      if (stateByNode === STATUS.TEXT_TOO_LONG) {
        const reason = getNodeErrorReason(nodeEl, { includeGlobalToast: true });
        setTaskTextTooLong(task, reason);
        changed = true;
        continue;
      }

      if (stateByNode === STATUS.ERROR) {
        const reason = getNodeErrorReason(nodeEl, { includeGlobalToast: true });
        if (isThrottleReason(reason)) {
          setTaskQueued(task, reason, THROTTLE_RECHECK_MS);
          changed = true;
          continue;
        }
        if (isDefinitiveTaskError(reason)) {
          setTaskError(task, reason);
          changed = true;
        }
      }
    }
    return changed;
  }

  function updateStatusTicking() {
    if (runtime.isRunning) {
      if (runtime.statusTickTimer) {
        clearInterval(runtime.statusTickTimer);
        runtime.statusTickTimer = null;
      }
      return;
    }
    if (!hasDynamicStatusTasks()) {
      if (runtime.statusTickTimer) {
        clearInterval(runtime.statusTickTimer);
        runtime.statusTickTimer = null;
      }
      return;
    }
    if (runtime.statusTickTimer) return;
    runtime.statusTickTimer = setInterval(() => {
      if (runtime.isRunning || !hasDynamicStatusTasks()) {
        if (runtime.statusTickTimer) {
          clearInterval(runtime.statusTickTimer);
          runtime.statusTickTimer = null;
        }
        return;
      }
      const changed = reconcileIdleRunningTasks();
      if (changed) return;
      renderTaskList();
    }, 1000);
  }

  function scrollTaskListToLatest() {
    if (!refs.taskList) return;
    requestAnimationFrame(() => {
      refs.taskList.scrollTop = refs.taskList.scrollHeight;
    });
  }

  function handleAddNodesFromSource(nodes, sourceLabel, foundCount) {
    const source = sourceLabel || "\u6dfb\u52a0\u4efb\u52a1";
    const list = Array.isArray(nodes) ? nodes.filter((n) => n && n.nodeId) : [];
    if (!list.length) {
      log(`${source}\uff1a\u672a\u53d1\u73b0\u53ef\u6dfb\u52a0\u7684\u4efb\u52a1\u3002`);
      return;
    }

    ensureGroupIntegrity();
    const selectableGroups = getSelectableTaskGroupsOrdered({ localOnly: true });
    if (selectableGroups.length > 1) {
      openGroupPickerModal(list, source);
      return;
    }

    const gid = selectableGroups[0] ? selectableGroups[0].id : getDefaultGroupId();
    const added = addTasks(list, { groupId: gid, allowCrossGroupDuplicate: true, askCrossGroupDuplicate: false });
    renderTaskList();
    if (added > 0) scrollTaskListToLatest();
    log(`${source}\uff1a\u53d1\u73b0 ${Number(foundCount || list.length)} \u4e2a\uff0c\u65b0\u589e ${added} \u4e2a\uff0c\u5df2\u52a0\u5165 ${getGroupName(gid)}\u3002`);
  }

  async function refreshTasksFromCanvas() {
    ensureGroupIntegrity();
    await publishSharedStateNow();
    await sleep(150);
    const sharedMerge = await mergeTasksFromSharedPool();
    renderTaskList();
    runtime.sharedDirtyHintShown = false;
    const sharedText =
      sharedMerge.addedGroups || sharedMerge.addedTasks
        ? `\uff0c\u6765\u81ea ${sharedMerge.windowCount || 0} \u4e2a\u7a97\u53e3\uff0c\u8bfb\u5230\u8fdc\u7aef\u4efb\u52a1 ${sharedMerge.remoteTaskTotal || 0} \u4e2a\uff0c\u65b0\u589e\u4efb\u52a1\u7ec4 ${sharedMerge.addedGroups} \u4e2a\uff0c\u4efb\u52a1 ${sharedMerge.addedTasks} \u4e2a`
        : sharedMerge.changed
          ? `\uff0c\u5df2\u540c\u6b65 ${sharedMerge.windowCount || 0} \u4e2a\u7a97\u53e3\uff0c\u8fdc\u7aef\u4efb\u52a1 ${sharedMerge.remoteTaskTotal || 0} \u4e2a\uff0c\u5df2\u66f4\u65b0\u5217\u8868\u72b6\u6001`
          : `\uff0c\u5df2\u68c0\u67e5 ${sharedMerge.windowCount || 0} \u4e2a\u7a97\u53e3\uff0c\u8bfb\u5230\u8fdc\u7aef\u4efb\u52a1 ${sharedMerge.remoteTaskTotal || 0} \u4e2a\uff0c\u65e0\u65b0\u589e\u4efb\u52a1`;
    const dedupeText =
      Number(sharedMerge.dedupedRemoteTasks || 0) > 0
        ? `\uff0c\u5df2\u81ea\u52a8\u6e05\u7406\u91cd\u590d\u540c\u6b65\u4efb\u52a1 ${sharedMerge.dedupedRemoteTasks} \u4e2a`
        : "";
    log(`\u5237\u65b0\u4efb\u52a1\uff1a\u4ec5\u540c\u6b65\u5176\u5b83\u7a97\u53e3\u4efb\u52a1\uff08\u4e0d\u626b\u63cf\u5f53\u524d\u753b\u5e03\u8282\u70b9\uff09${sharedText}${dedupeText}\u3002`);

    if (sharedMerge.changed) {
      scheduleSharedStatePublish(true);
    }
    scheduleAutoRemoteSync();
  }

  function makeUniqueGroupName(baseName, usedLowerNames) {
    const base = String(baseName || "").trim() || buildAutoGroupName(getNextGroupDisplayIndex());
    const used = usedLowerNames instanceof Set ? usedLowerNames : new Set();
    const baseLower = base.toLowerCase();
    if (!used.has(baseLower)) return base;

    let idx = 2;
    let candidate = `${base}(${idx})`;
    while (used.has(candidate.toLowerCase())) {
      idx += 1;
      candidate = `${base}(${idx})`;
    }
    return candidate;
  }

  function buildImportedTaskFromShared(sharedTask, mappedGroupId) {
    const task = normalizeSharedTask(sharedTask);
    if (!task) return null;
    const stableRemoteTaskId =
      String(task.taskId || "").trim() || createStableRemoteTaskId(task, mappedGroupId) || createUniqueTaskId();
    const incomingStatus = String(task.status || STATUS.PENDING);
    const allowedStatuses = new Set([
      STATUS.PENDING,
      STATUS.RUNNING,
      STATUS.COMPLETED,
      STATUS.ERROR,
      STATUS.TEXT_TOO_LONG,
      STATUS.RETRY_WAIT,
      STATUS.WAIT_UPSTREAM
    ]);
    const repeatTarget = getTaskRepeatTarget(task);
    const repeatDone = getTaskRepeatDone(task, repeatTarget);
    let importedStatus = allowedStatuses.has(incomingStatus) ? incomingStatus : STATUS.PENDING;
    if (importedStatus === STATUS.COMPLETED && repeatDone < repeatTarget) {
      importedStatus = STATUS.PENDING;
    }
    const terminal =
      importedStatus === STATUS.COMPLETED || importedStatus === STATUS.ERROR || importedStatus === STATUS.TEXT_TOO_LONG;
    const importedDuration = Math.max(0, Math.floor(Number(task.runDurationSec || 0)));
    return {
      taskId: stableRemoteTaskId,
      nodeId: task.nodeId,
      name: task.name || `\u8282\u70b9_${task.nodeId.slice(0, 8)}`,
      modelName: normalizeModelName(task.modelName || ""),
      modelKind: normalizeModelKind(task.modelKind || ""),
      groupId: mappedGroupId || getDefaultGroupId(),
      sourceInstanceId: task.sourceInstanceId || "",
      sourceWindowLabel: resolveSourceLabel(task.sourceInstanceId || "", task.sourceWindowLabel || ""),
      createdAt: Number(task.createdAt || 0) || Date.now(),
      pageLabel: String(task.pageLabel || ""),
      enabled: terminal ? false : task.enabled !== false,
      status: importedStatus,
      retryAt: Number(task.retryAt || 0),
      startedAt: importedStatus === STATUS.RUNNING ? Number(task.startedAt || 0) : 0,
      runFirstAcceptedAt: importedStatus === STATUS.RUNNING ? Number(task.startedAt || 0) : 0,
      runDurationSec: importedDuration,
      repeatTarget,
      repeatDone: importedStatus === STATUS.COMPLETED ? repeatTarget : repeatDone,
      downloadCountBeforeRun: 0,
      timeoutDefers: 0,
      attempts: 0,
      attemptsThisRun: 0,
      runToken: 0,
      runAccepted: false,
      assetKeysBeforeRun: [],
      globalAssetKeysBeforeRun: [],
      lastError: String(task.lastError || "")
    };
  }

  function buildRemoteStateFingerprint(groups, tasks) {
    const normalizedGroups = Array.isArray(groups)
      ? groups
          .map((group) => ({
            id: String(group && group.id ? group.id : ""),
            name: String(group && group.name ? group.name : ""),
            sourceInstanceId: String(group && group.sourceInstanceId ? group.sourceInstanceId : ""),
            sourceWindowLabel: String(group && group.sourceWindowLabel ? group.sourceWindowLabel : ""),
            createdAt: Number(group && group.createdAt ? group.createdAt : 0),
            pageLabel: String(group && group.pageLabel ? group.pageLabel : "")
          }))
          .sort((a, b) => {
            if (a.id !== b.id) return a.id.localeCompare(b.id);
            if (a.name !== b.name) return a.name.localeCompare(b.name);
            if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
            return a.sourceInstanceId.localeCompare(b.sourceInstanceId);
          })
      : [];
    const normalizedTasks = Array.isArray(tasks)
      ? tasks
          .map((task) => ({
            identity: getTaskLegacyIdentityKey(task) || getTaskIdentityKey(task),
            taskId: String(task && task.taskId ? task.taskId : ""),
            groupId: String(task && task.groupId ? task.groupId : ""),
            nodeId: String(task && task.nodeId ? task.nodeId : ""),
            modelName: String(task && task.modelName ? task.modelName : ""),
            modelKind: String(task && task.modelKind ? task.modelKind : ""),
            sourceInstanceId: String(task && task.sourceInstanceId ? task.sourceInstanceId : ""),
            status: String(task && task.status ? task.status : ""),
            enabled: task && task.enabled !== false,
            startedAt: Number(task && task.startedAt ? task.startedAt : 0),
            retryAt: Number(task && task.retryAt ? task.retryAt : 0),
            runDurationSec: Number(task && task.runDurationSec ? task.runDurationSec : 0),
            repeatTarget: Number(task && task.repeatTarget ? task.repeatTarget : 1),
            repeatDone: Number(task && task.repeatDone ? task.repeatDone : 0),
            lastError: String(task && task.lastError ? task.lastError : ""),
            createdAt: Number(task && task.createdAt ? task.createdAt : 0),
            pageLabel: String(task && task.pageLabel ? task.pageLabel : "")
          }))
          .sort((a, b) => {
            if (a.identity !== b.identity) return a.identity.localeCompare(b.identity);
            if (a.taskId !== b.taskId) return a.taskId.localeCompare(b.taskId);
            if (a.groupId !== b.groupId) return a.groupId.localeCompare(b.groupId);
            if (a.nodeId !== b.nodeId) return a.nodeId.localeCompare(b.nodeId);
            if (a.modelKind !== b.modelKind) return a.modelKind.localeCompare(b.modelKind);
            if (a.modelName !== b.modelName) return a.modelName.localeCompare(b.modelName);
            if (a.status !== b.status) return a.status.localeCompare(b.status);
            if (a.startedAt !== b.startedAt) return a.startedAt - b.startedAt;
            if (a.runDurationSec !== b.runDurationSec) return a.runDurationSec - b.runDurationSec;
            if (a.repeatTarget !== b.repeatTarget) return a.repeatTarget - b.repeatTarget;
            if (a.repeatDone !== b.repeatDone) return a.repeatDone - b.repeatDone;
            if (a.retryAt !== b.retryAt) return a.retryAt - b.retryAt;
            if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
            return a.sourceInstanceId.localeCompare(b.sourceInstanceId);
          })
      : [];
    return JSON.stringify({ groups: normalizedGroups, tasks: normalizedTasks });
  }

  async function mergeTasksFromSharedPool() {
    ensureTaskIds();
    const snapshots = (await readAllSharedSnapshots())
      .map((snapshot) => normalizeSharedSnapshot(snapshot))
      .filter(
        (snapshot) =>
          snapshot &&
          snapshot.instanceId &&
          snapshot.instanceId !== runtime.instanceId &&
          Number(snapshot.snapshotVersion || 0) >= SHARED_SNAPSHOT_VERSION
      )
      .sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0));
    runtime.sharedRemoteFingerprint = buildRemoteSharedFingerprint(snapshots);

    ensureGroupIntegrity();
    const localGroups = state.taskGroups
      .filter((group) => group && isOwnedByCurrentWindow(group))
      .map((group) => normalizeGroup(group))
      .filter(Boolean)
      .sort(compareTaskGroupByCreationOrder);
    const localTasks = state.tasks
      .filter((task) => task && isOwnedByCurrentWindow(task))
      .map((task) => normalizeTask(task))
      .filter(Boolean);
    const previousRemoteGroups = state.taskGroups
      .filter((group) => group && !isOwnedByCurrentWindow(group))
      .map((group) => normalizeGroup(group))
      .filter(Boolean);
    const previousRemoteTasks = state.tasks
      .filter((task) => task && !isOwnedByCurrentWindow(task))
      .map((task) => normalizeTask(task))
      .filter(Boolean);

    const previousRemoteFingerprint = buildRemoteStateFingerprint(previousRemoteGroups, previousRemoteTasks);
    const usedLowerNames = new Set(localGroups.map((group) => String(group.name || "").toLowerCase()).filter(Boolean));
    const remoteGroupsById = new Map();
    const remoteTasksRaw = [];
    let remoteTaskTotal = 0;
    const sourceWindows = new Set();

    for (const snapshot of snapshots) {
      const remoteGroups = Array.isArray(snapshot.taskGroups)
        ? snapshot.taskGroups
            .slice()
            .sort((a, b) => {
              const aCreated = Number(a && a.createdAt ? a.createdAt : 0);
              const bCreated = Number(b && b.createdAt ? b.createdAt : 0);
              if (aCreated > 0 && bCreated > 0 && aCreated !== bCreated) return aCreated - bCreated;
              return Number(a.order || 0) - Number(b.order || 0);
            })
        : [];

      for (const remoteGroup of remoteGroups) {
        if (!remoteGroup || !remoteGroup.id) continue;
        if (remoteGroupsById.has(remoteGroup.id)) continue;
        const normalizedGroup = normalizeGroup({
          ...remoteGroup,
          sourceInstanceId: remoteGroup && remoteGroup.sourceInstanceId ? remoteGroup.sourceInstanceId : snapshot.instanceId,
          sourceWindowLabel: remoteGroup && remoteGroup.sourceWindowLabel ? remoteGroup.sourceWindowLabel : snapshot.windowLabel
        });
        if (!normalizedGroup) continue;
        const desiredName =
          String(remoteGroup.name || "").trim() ||
          buildAutoGroupName(getNextGroupDisplayIndex(), remoteGroup && remoteGroup.pageLabel ? remoteGroup.pageLabel : snapshot.windowLabel);
        const uniqueName = makeUniqueGroupName(desiredName, usedLowerNames);
        remoteGroupsById.set(remoteGroup.id, {
          ...normalizedGroup,
          name: uniqueName,
          order: 0,
          sourceInstanceId: String(normalizedGroup.sourceInstanceId || snapshot.instanceId || "").trim(),
          sourceWindowLabel: resolveSourceLabel(
            String(normalizedGroup.sourceInstanceId || snapshot.instanceId || "").trim(),
            normalizedGroup.sourceWindowLabel || snapshot.windowLabel || ""
          ),
          createdAt: Number(normalizedGroup.createdAt || 0),
          pageLabel: String(normalizedGroup.pageLabel || "")
        });
        usedLowerNames.add(uniqueName.toLowerCase());
      }

      const remoteTasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
      if (remoteTasks.length || remoteGroups.length) {
        sourceWindows.add(snapshot.instanceId);
      }
      remoteTaskTotal += remoteTasks.length;
      for (const remoteTask of remoteTasks) {
        const normalizedTask = normalizeSharedTask(remoteTask, snapshot.instanceId, snapshot.windowLabel || "");
        if (!normalizedTask || !normalizedTask.nodeId) continue;

        let mappedGroupId = normalizedTask.groupId;
        if (!mappedGroupId) {
          mappedGroupId = `group-remote-${hashTextStable(`${snapshot.instanceId}:${normalizedTask.nodeId}`)}`;
        }
        if (!remoteGroupsById.has(mappedGroupId)) {
          const fallbackName = makeUniqueGroupName(
            buildAutoGroupName(getNextGroupDisplayIndex(), normalizedTask.pageLabel || snapshot.windowLabel),
            usedLowerNames
          );
          const fallbackGroup = normalizeGroup({
            id: mappedGroupId,
            name: fallbackName,
            order: 0,
            sourceInstanceId: normalizedTask.sourceInstanceId || snapshot.instanceId,
            sourceWindowLabel: resolveSourceLabel(
              normalizedTask.sourceInstanceId || snapshot.instanceId,
              normalizedTask.sourceWindowLabel || snapshot.windowLabel || ""
            ),
            createdAt: Number(normalizedTask.createdAt || 0) || Number(snapshot.updatedAt || 0) || Date.now(),
            pageLabel: String(normalizedTask.pageLabel || "")
          });
          if (fallbackGroup) {
            remoteGroupsById.set(mappedGroupId, fallbackGroup);
            usedLowerNames.add(fallbackGroup.name.toLowerCase());
          }
        }

        const importedTask = buildImportedTaskFromShared(normalizedTask, mappedGroupId);
        if (!importedTask) continue;
        remoteTasksRaw.push(importedTask);
      }
    }

    const remoteTaskByIdentity = new Map();
    for (const task of remoteTasksRaw) {
      const identity =
        getTaskLegacyIdentityKey(task) ||
        getTaskIdentityKey(task) ||
        `${String(task.sourceInstanceId || "")}|${String(task.groupId || "")}|${String(task.nodeId || "")}`;
      if (!identity) continue;
      const prev = remoteTaskByIdentity.get(identity);
      if (!prev || isBetterRemoteTaskCandidate(task, prev)) {
        remoteTaskByIdentity.set(identity, task);
      }
    }
    const remoteTasks = Array.from(remoteTaskByIdentity.values());
    const dedupedRemoteTasks = Math.max(0, remoteTasksRaw.length - remoteTasks.length);
    const remoteGroups = Array.from(remoteGroupsById.values()).sort(compareTaskGroupByCreationOrder);

    const nextTaskGroups = [...localGroups, ...remoteGroups]
      .sort(compareTaskGroupByCreationOrder)
      .map((group, index) => ({ ...group, order: index + 1 }));
    const nextTasks = [...localTasks, ...remoteTasks];
    const nextRemoteFingerprint = buildRemoteStateFingerprint(remoteGroups, remoteTasks);
    const changed = previousRemoteFingerprint !== nextRemoteFingerprint;

    if (changed) {
      state.taskGroups = nextTaskGroups;
      state.tasks = nextTasks;
      dedupeRemoteTasks();
      cleanupGroups();
      persistState();
    }
    return {
      changed,
      addedGroups: Math.max(0, remoteGroups.length - previousRemoteGroups.length),
      addedTasks: Math.max(0, remoteTasks.length - previousRemoteTasks.length),
      windowCount: sourceWindows.size,
      remoteTaskTotal,
      dedupedRemoteTasks
    };
  }

  function getDisplayStatus(task) {
    if (!task) return "\u5f85\u8fd0\u884c";
    const repeat = getTaskRepeatInfo(task);
    const pendingWithDetails = (details) => {
      if (repeat.show) {
        const progress = `${repeat.currentRound}/${repeat.target}`;
        return details ? `\u5f85\u8fd0\u884c(${progress}\uff0c${details})` : `\u5f85\u8fd0\u884c(${progress})`;
      }
      return details ? `\u5f85\u8fd0\u884c(${details})` : "\u5f85\u8fd0\u884c";
    };
    if (!task.status) return pendingWithDetails("");
    if (task.status === STATUS.RUNNING) {
      const baseSec = Math.max(0, Math.floor(Number(task.runDurationSec || 0)));
      const liveSec = task.startedAt ? Math.max(0, Math.floor((Date.now() - Number(task.startedAt)) / 1000)) : 0;
      const elapsed = baseSec + liveSec;
      if (repeat.show) {
        const progress = `${repeat.currentRound}/${repeat.target}`;
        return elapsed > 0
          ? `\u6b63\u5728\u8fd0\u884c(${progress}\uff0c${formatElapsedLabel(elapsed)})`
          : `\u6b63\u5728\u8fd0\u884c(${progress})`;
      }
      return elapsed > 0 ? `\u6b63\u5728\u8fd0\u884c(${formatElapsedLabel(elapsed)})` : "\u6b63\u5728\u8fd0\u884c";
    }
    if (task.status === STATUS.COMPLETED) {
      const totalSec = Math.max(0, Math.floor(Number(task.runDurationSec || 0)));
      if (repeat.show) {
        return `\u5df2\u5b8c\u6210(${repeat.done}/${repeat.target}\uff0c${formatElapsedLabel(totalSec)})`;
      }
      return `\u5df2\u5b8c\u6210(${formatElapsedLabel(totalSec)})`;
    }
    if (task.status === STATUS.ERROR) {
      return repeat.show ? `\u4efb\u52a1\u5f02\u5e38(${repeat.done}/${repeat.target})` : "\u4efb\u52a1\u5f02\u5e38";
    }
    if (task.status === STATUS.TEXT_TOO_LONG) {
      return repeat.show ? `\u5b57\u6570\u8d85\u9650(${repeat.done}/${repeat.target})` : "\u5b57\u6570\u8d85\u9650";
    }
    if (task.status === STATUS.WAIT_UPSTREAM) {
      const leftSec = Math.max(0, Math.ceil((Number(task.retryAt || 0) - Date.now()) / 1000));
      if (isThrottleReason(task.lastError)) {
        return pendingWithDetails(
          leftSec > 0 ? `\u6392\u961f\u4e2d ${formatElapsedLabel(leftSec)}` : "\u6392\u961f\u4e2d"
        );
      }
      if (String(task.lastError || "").toLowerCase().includes("source window")) {
        return pendingWithDetails(
          leftSec > 0
            ? `\u7b49\u5f85\u6765\u6e90\u7a97\u53e3 ${formatElapsedLabel(leftSec)}`
            : "\u7b49\u5f85\u6765\u6e90\u7a97\u53e3"
        );
      }
      if (isTopazTask(task) && !isTopazPrerequisitesReady(task)) return pendingWithDetails("\u7b49\u5f85\u4e0a\u6e38");
      if (leftSec > 0) return pendingWithDetails(formatElapsedLabel(leftSec));
      return pendingWithDetails("");
    }
    if (task.status === STATUS.RETRY_WAIT) {
      const leftSec = Math.max(0, Math.ceil((Number(task.retryAt || 0) - Date.now()) / 1000));
      return leftSec > 0 ? pendingWithDetails(formatElapsedLabel(leftSec)) : pendingWithDetails("");
    }
    return pendingWithDetails("");
  }

  function freezeTaskRunDuration(task) {
    if (!task) return;
    const startedAt = Number(task.startedAt || 0);
    if (!startedAt || !Number.isFinite(startedAt)) return;
    const deltaSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    task.runDurationSec = Math.max(0, Math.floor(Number(task.runDurationSec || 0)) + deltaSec);
    task.startedAt = 0;
  }

  function ensureTaskRunStarted(task) {
    if (!task) return;
    if (!Number(task.startedAt || 0)) {
      task.startedAt = Date.now();
    }
  }

  function formatElapsedLabel(totalSeconds) {
    const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const minutes = Math.floor(sec / 60);
    const seconds = sec % 60;
    return `${minutes}\u5206${seconds}\u79d2`;
  }

  function addTasks(nodes, options) {
    if (!nodes.length) return 0;
    ensureGroupIntegrity();
    const opts = options || {};
    const targetGroupId = opts.groupId || resolveAddTargetGroupId();
    const askCrossGroupDuplicate = opts.askCrossGroupDuplicate !== false;

    const sameGroupIds = new Set(
      state.tasks.filter((t) => t.groupId === targetGroupId).map((t) => t.nodeId)
    );
    const crossGroupDupNodes = nodes.filter((node) => {
      if (!node || !node.nodeId) return false;
      if (sameGroupIds.has(node.nodeId)) return false;
      return state.tasks.some((t) => t.nodeId === node.nodeId && t.groupId !== targetGroupId);
    });

    let allowCrossGroupDuplicate = opts.allowCrossGroupDuplicate === true;
    if (crossGroupDupNodes.length && !allowCrossGroupDuplicate && askCrossGroupDuplicate) {
      const names = crossGroupDupNodes
        .slice(0, 6)
        .map((n) => n.name)
        .join("\u3001");
      allowCrossGroupDuplicate = window.confirm(
        `\u68c0\u6d4b\u5230 ${crossGroupDupNodes.length} \u4e2a\u4efb\u52a1\u5df2\u5b58\u5728\u5176\u4ed6\u4efb\u52a1\u7ec4\uff1a${names}\u3002\u662f\u5426\u7ee7\u7eed\u52a0\u5165\u5230\u5f53\u524d\u4efb\u52a1\u7ec4\uff1f`
      );
    }

    let added = 0;
    const currentPageLabel = getCurrentPageLabel();
    for (const node of nodes) {
      if (!node.nodeId) continue;
      if (sameGroupIds.has(node.nodeId)) continue;
      const existsCrossGroup = state.tasks.some((t) => t.nodeId === node.nodeId && t.groupId !== targetGroupId);
      if (existsCrossGroup && !allowCrossGroupDuplicate) continue;
      const taskName = buildWorkflowTaskNameFromNodeName(node.name || "", currentPageLabel);
      state.tasks.push({
        taskId: createUniqueTaskId(),
        nodeId: node.nodeId,
        name: taskName || `\u8282\u70b9_${node.nodeId.slice(0, 8)}`,
        modelName: normalizeModelName(node.modelName || ""),
        modelKind: normalizeModelKind(node.modelKind || ""),
        groupId: targetGroupId,
        sourceInstanceId: runtime.instanceId,
        sourceWindowLabel: runtime.windowLabel,
        createdAt: Date.now(),
        pageLabel: currentPageLabel,
        enabled: true,
        status: STATUS.PENDING,
        retryAt: 0,
        startedAt: 0,
        runFirstAcceptedAt: 0,
        runDurationSec: 0,
        repeatTarget: 1,
        repeatDone: 0,
        downloadCountBeforeRun: 0,
        timeoutDefers: 0,
        attempts: 0,
        attemptsThisRun: 0,
        runToken: 0,
        runAccepted: false,
        assetKeysBeforeRun: [],
        globalAssetKeysBeforeRun: [],
        lastError: ""
      });
      sameGroupIds.add(node.nodeId);
      added += 1;
    }
    persistState();
    return added;
  }

  function resolveAddTargetGroupId() {
    ensureGroupIntegrity();
    return getDefaultGroupId();
  }

  function getDefaultGroupId() {
    ensureGroupIntegrity();
    const localGroups = getLocalTaskGroupsOrdered();
    if (localGroups.length) return localGroups[0].id;
    const autoIndex = getNextGroupDisplayIndex();
    const newGroup = {
      id: createUniqueGroupId(),
      name: buildAutoGroupName(autoIndex),
      order: state.taskGroups.length + 1,
      sourceInstanceId: runtime.instanceId,
      sourceWindowLabel: runtime.windowLabel,
      createdAt: Date.now(),
      pageLabel: getCurrentPageLabel()
    };
    state.taskGroups.push(newGroup);
    state.nextGroupSeq = Math.max(Number(state.nextGroupSeq || 2), autoIndex + 1, 2);
    sortTaskGroupsByCreationOrder();
    return newGroup.id;
  }

  function getNextGroupDisplayIndex() {
    ensureGroupIntegrity();
    const used = new Set();
    for (const group of state.taskGroups) {
      const m = String(group && group.name ? group.name : "").match(/^\s*\u4efb\u52a1\u7ec4(\d+)/);
      if (!m) continue;
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) used.add(n);
    }
    let idx = 1;
    while (used.has(idx)) idx += 1;
    return idx;
  }

  function createUniqueGroupId() {
    return `group-${Date.now().toString(36)}-${runtime.instanceId}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function createTaskGroup(customName) {
    ensureGroupIntegrity();
    const autoIndex = getNextGroupDisplayIndex();
    const group = {
      id: createUniqueGroupId(),
      name: customName || buildAutoGroupName(autoIndex),
      order: 0,
      sourceInstanceId: runtime.instanceId,
      sourceWindowLabel: runtime.windowLabel,
      createdAt: Date.now(),
      pageLabel: getCurrentPageLabel()
    };
    state.nextGroupSeq = Math.max(Number(state.nextGroupSeq || 2), autoIndex + 1, 2);
    state.taskGroups.push(group);
    sortTaskGroupsByCreationOrder();
    return state.taskGroups.find((item) => item.id === group.id) || group;
  }

  async function syncTaskGroupsBeforeCreateGroup() {
    try {
      await publishSharedStateNow();
      await sleep(120);
      await mergeTasksFromSharedPool();
    } catch (err) {
      console.warn("[RunwayQueue] pre-create group sync failed", err);
    }
    ensureGroupIntegrity();
  }

  function getOrCreateAppendGroupId() {
    ensureGroupIntegrity();
    if (runtime.appendGroupId && state.taskGroups.some((g) => g.id === runtime.appendGroupId)) {
      return runtime.appendGroupId;
    }

    const activeGroupIds = getActiveGroupIdsOrdered();
    if (activeGroupIds.length >= 2) {
      runtime.appendGroupId = activeGroupIds[1];
      return runtime.appendGroupId;
    }

    const newGroup = createTaskGroup();
    runtime.appendGroupId = newGroup.id;
    log(`\u8fd0\u884c\u4e2d\u68c0\u6d4b\u5230\u65b0\u589e\u4efb\u52a1\uff0c\u81ea\u52a8\u521b\u5efa ${newGroup.name}\u3002`);
    return runtime.appendGroupId;
  }

  function normalizeGroup(group) {
    if (!group || typeof group !== "object") return null;
    const id = typeof group.id === "string" ? group.id.trim() : "";
    if (!id) return null;
    const name = typeof group.name === "string" && group.name.trim() ? group.name.trim() : `\u4efb\u52a1\u7ec4`;
    const order = Number(group.order || 0);
    const rawLabel = String(group.sourceWindowLabel || "").trim();
    let sourceInstanceId = String(group.sourceInstanceId || "").trim();
    if (!sourceInstanceId && (!rawLabel || rawLabel.startsWith("\u672c\u7a97\u53e3("))) {
      sourceInstanceId = runtime.instanceId;
    }
    const sourceWindowLabel = resolveSourceLabel(sourceInstanceId, rawLabel);
    const createdAt = Number(group.createdAt || 0);
    const pageLabel =
      typeof group.pageLabel === "string" && group.pageLabel.trim() ? group.pageLabel.trim().slice(0, 120) : "";
    return {
      id,
      name,
      order: Number.isFinite(order) ? order : 0,
      sourceInstanceId,
      sourceWindowLabel,
      createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.floor(createdAt) : 0,
      pageLabel
    };
  }

  function compareTaskGroupByCreationOrder(a, b) {
    const aCreated = Number(a && a.createdAt ? a.createdAt : 0);
    const bCreated = Number(b && b.createdAt ? b.createdAt : 0);
    const aHasCreated = aCreated > 0;
    const bHasCreated = bCreated > 0;
    if (aHasCreated && bHasCreated && aCreated !== bCreated) return aCreated - bCreated;
    if (aHasCreated !== bHasCreated) return aHasCreated ? -1 : 1;

    const aOrder = Number(a && a.order ? a.order : 0);
    const bOrder = Number(b && b.order ? b.order : 0);
    const aHasOrder = aOrder > 0;
    const bHasOrder = bOrder > 0;
    if (aHasOrder && bHasOrder && aOrder !== bOrder) return aOrder - bOrder;
    if (aHasOrder !== bHasOrder) return aHasOrder ? -1 : 1;

    const aName = String(a && a.name ? a.name : "");
    const bName = String(b && b.name ? b.name : "");
    if (aName !== bName) {
      const nameCmp = aName.localeCompare(bName, "zh-CN");
      if (nameCmp !== 0) return nameCmp;
    }

    const aSource = String(a && a.sourceInstanceId ? a.sourceInstanceId : "");
    const bSource = String(b && b.sourceInstanceId ? b.sourceInstanceId : "");
    if (aSource !== bSource) return aSource.localeCompare(bSource);

    return String(a && a.id ? a.id : "").localeCompare(String(b && b.id ? b.id : ""));
  }

  function sortTaskGroupsByCreationOrder() {
    state.taskGroups = state.taskGroups
      .map(normalizeGroup)
      .filter(Boolean)
      .sort(compareTaskGroupByCreationOrder)
      .map((g, idx) => ({
        name: normalizeAutoGroupName(g.name, idx + 1, g.pageLabel || ""),
        id: g.id,
        order: idx + 1,
        sourceInstanceId: String(g.sourceInstanceId || "").trim() || runtime.instanceId,
        sourceWindowLabel: resolveSourceLabel(String(g.sourceInstanceId || "").trim() || runtime.instanceId, g.sourceWindowLabel || ""),
        createdAt: Number(g.createdAt || 0) || 0,
        pageLabel: String(g.pageLabel || "")
      }));
  }

  function ensureGroupIntegrity() {
    if (!Array.isArray(state.taskGroups)) state.taskGroups = [];

    if (!state.taskGroups.length && state.tasks.length) {
      const firstTaskWithGroup = state.tasks.find((task) => task && task.groupId);
      const fallbackId = firstTaskWithGroup && firstTaskWithGroup.groupId ? firstTaskWithGroup.groupId : createUniqueGroupId();
      state.taskGroups.push({
        id: fallbackId,
        name: buildAutoGroupName(1, firstTaskWithGroup && firstTaskWithGroup.pageLabel ? firstTaskWithGroup.pageLabel : ""),
        order: 1,
        sourceInstanceId: runtime.instanceId,
        sourceWindowLabel: runtime.windowLabel,
        createdAt: Date.now(),
        pageLabel: getCurrentPageLabel()
      });
    }

    const existingIds = new Set(state.taskGroups.map((g) => g.id));
    let fallbackGroupId = state.taskGroups[0] ? state.taskGroups[0].id : "";
    for (const task of state.tasks) {
      if (!task.groupId) {
        if (!fallbackGroupId) {
          const autoIndex = Math.max(1, state.taskGroups.length + 1);
          const fallbackGroup = {
            id: createUniqueGroupId(),
            name: buildAutoGroupName(autoIndex, task.pageLabel || ""),
            order: state.taskGroups.length + 1,
            sourceInstanceId: runtime.instanceId,
            sourceWindowLabel: runtime.windowLabel,
            createdAt: Date.now(),
            pageLabel: getCurrentPageLabel()
          };
          state.taskGroups.push(fallbackGroup);
          existingIds.add(fallbackGroup.id);
          fallbackGroupId = fallbackGroup.id;
        }
        task.groupId = fallbackGroupId;
      }
      if (!existingIds.has(task.groupId)) {
        state.taskGroups.push({
          id: task.groupId,
          name: buildAutoGroupName(state.taskGroups.length + 1, task.pageLabel || ""),
          order: state.taskGroups.length + 1,
          sourceInstanceId: String(task.sourceInstanceId || "").trim() || runtime.instanceId,
          sourceWindowLabel: resolveSourceLabel(String(task.sourceInstanceId || "").trim() || runtime.instanceId, task.sourceWindowLabel || ""),
          createdAt: Number(task.createdAt || 0) || Date.now(),
          pageLabel: String(task.pageLabel || "")
        });
        existingIds.add(task.groupId);
      }
    }

    // Self-heal: if a remote task was accidentally attached to a local group,
    // remap it to a group that belongs to its source window so queue dispatch won't be blocked.
    const groupsById = new Map(state.taskGroups.map((group) => [group.id, group]));
    const firstRemoteGroupBySource = new Map();
    for (const group of state.taskGroups) {
      if (!group || !group.id) continue;
      const sourceId = String(group.sourceInstanceId || "").trim();
      if (!sourceId || isLocalSourceInstance(sourceId)) continue;
      if (!firstRemoteGroupBySource.has(sourceId)) {
        firstRemoteGroupBySource.set(sourceId, group.id);
      }
    }
    for (const task of state.tasks) {
      if (!task) continue;
      const taskSourceId = String(task.sourceInstanceId || "").trim();
      if (!taskSourceId || isLocalSourceInstance(taskSourceId)) continue;
      const currentGroup = groupsById.get(task.groupId);
      const currentGroupSourceId = String(currentGroup && currentGroup.sourceInstanceId ? currentGroup.sourceInstanceId : "").trim();
      if (currentGroup && currentGroupSourceId === taskSourceId && !isLocalSourceInstance(currentGroupSourceId)) {
        continue;
      }
      let targetGroupId = firstRemoteGroupBySource.get(taskSourceId) || "";
      if (!targetGroupId) {
        const preferredId = `group-src-${hashTextStable(`${runtime.workflowKey}|${taskSourceId}`)}`;
        let nextId = preferredId;
        const occupied = groupsById.get(preferredId);
        if (occupied) {
          const occupiedSource = String(occupied.sourceInstanceId || "").trim();
          if (occupiedSource && occupiedSource !== taskSourceId) {
            nextId = createUniqueGroupId();
          }
        }
        const sourceLabel = resolveSourceLabel(taskSourceId, task.sourceWindowLabel || "");
        const nextGroup = {
          id: nextId,
          name: buildAutoGroupName(Math.max(1, state.taskGroups.length + 1), task.pageLabel || sourceLabel),
          order: state.taskGroups.length + 1,
          sourceInstanceId: taskSourceId,
          sourceWindowLabel: sourceLabel,
          createdAt: Number(task.createdAt || 0) || Date.now(),
          pageLabel: String(task.pageLabel || "")
        };
        state.taskGroups.push(nextGroup);
        groupsById.set(nextGroup.id, nextGroup);
        existingIds.add(nextGroup.id);
        firstRemoteGroupBySource.set(taskSourceId, nextGroup.id);
        targetGroupId = nextGroup.id;
      }
      if (targetGroupId && task.groupId !== targetGroupId) {
        task.groupId = targetGroupId;
      }
    }

    sortTaskGroupsByCreationOrder();

    let maxSeq = 1;
    for (const g of state.taskGroups) {
      const m = g.name && g.name.match(/(\d+)$/);
      if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
    }
    state.nextGroupSeq = Math.max(Number(state.nextGroupSeq || 2), maxSeq + 1, 2);
  }

  function cleanupGroups() {
    ensureGroupIntegrity();
    const seen = new Set();
    state.taskGroups = state.taskGroups.filter((g) => {
      if (!g || !g.id || seen.has(g.id)) return false;
      seen.add(g.id);
      return true;
    });
    sortTaskGroupsByCreationOrder();
    if (runtime.appendGroupId && !state.taskGroups.some((g) => g.id === runtime.appendGroupId)) {
      runtime.appendGroupId = "";
    }
  }

  function deleteTaskGroup(groupId) {
    if (!groupId) return { removedGroup: false, removedTasks: 0, groupName: "" };
    const groupName = getGroupName(groupId);
    const beforeTasks = state.tasks.length;
    const beforeGroups = state.taskGroups.length;

    state.tasks = state.tasks.filter((task) => task.groupId !== groupId);
    state.taskGroups = state.taskGroups.filter((group) => group.id !== groupId);

    if (state.tasks.length) {
      cleanupGroups();
    } else {
      clearAllTaskGroups();
    }
    persistState();

    return {
      removedGroup: beforeGroups !== state.taskGroups.length,
      removedTasks: Math.max(0, beforeTasks - state.tasks.length),
      groupName
    };
  }

  function clearAllTaskGroups() {
    state.taskGroups = [];
    state.nextGroupSeq = 2;
    runtime.appendGroupId = "";
    runtime.activeExecGroupId = "";
    runtime.pendingAddGroupId = "";
  }

  function isTaskActiveChecked(task) {
    if (!task || task.enabled === false) return false;
    if (runtime.queueOwnedOnly && !isOwnedByCurrentWindow(task)) return false;
    return (
      task.status === STATUS.PENDING ||
      task.status === STATUS.RUNNING ||
      task.status === STATUS.RETRY_WAIT ||
      task.status === STATUS.WAIT_UPSTREAM
    );
  }

  function canTaskRunInCurrentCanvas(task) {
    if (!task) return false;
    if (isOwnedByCurrentWindow(task)) return true;
    if (task.status === STATUS.RUNNING) return true;
    return Boolean(findNodeElement(task));
  }

  function isTopazTask(task) {
    const name = String(task && task.name ? task.name : "").toLowerCase();
    return TOPAZ_HINTS.some((k) => name.includes(k));
  }

  function isLikelyVideoProducerTask(task) {
    if (!task || isTopazTask(task)) return false;
    const name = String(task.name || "").toLowerCase();
    return VIDEO_PRODUCER_HINTS.some((k) => name.includes(k));
  }

  function getTaskNodeX(task) {
    const el = findNodeElement(task);
    if (!el || !el.getBoundingClientRect) return Number.POSITIVE_INFINITY;
    const rect = el.getBoundingClientRect();
    return Number.isFinite(rect.left) ? rect.left : Number.POSITIVE_INFINITY;
  }

  function getUpstreamNodeIds(targetNodeId) {
    const ids = new Set();
    if (!targetNodeId) return ids;
    const knownNodeIds = state.tasks.map((t) => t && t.nodeId).filter(Boolean);
    const edgeEls = Array.from(document.querySelectorAll(".react-flow__edge,[data-source][data-target],[data-edgeid]"));

    for (const edgeEl of edgeEls) {
      let source =
        edgeEl.getAttribute("data-source") ||
        edgeEl.getAttribute("data-sourceid") ||
        edgeEl.getAttribute("source") ||
        (edgeEl.dataset && (edgeEl.dataset.source || edgeEl.dataset.sourceid));
      let target =
        edgeEl.getAttribute("data-target") ||
        edgeEl.getAttribute("data-targetid") ||
        edgeEl.getAttribute("target") ||
        (edgeEl.dataset && (edgeEl.dataset.target || edgeEl.dataset.targetid));

      const edgeId =
        edgeEl.getAttribute("data-id") ||
        edgeEl.getAttribute("data-edgeid") ||
        (edgeEl.dataset && (edgeEl.dataset.id || edgeEl.dataset.edgeid)) ||
        "";

      if ((!source || !target) && edgeId && edgeId.includes(targetNodeId)) {
        let bestSource = "";
        let bestPos = -1;
        const targetPos = edgeId.indexOf(targetNodeId);
        for (const candidate of knownNodeIds) {
          if (!candidate || candidate === targetNodeId) continue;
          const pos = edgeId.indexOf(candidate);
          if (pos >= 0 && targetPos >= 0 && pos < targetPos && pos > bestPos) {
            bestSource = candidate;
            bestPos = pos;
          }
        }
        if (!source && bestSource) source = bestSource;
        if (!target && bestSource) target = targetNodeId;
      }

      if (source && target && String(target) === String(targetNodeId)) {
        ids.add(String(source));
      }
    }
    return ids;
  }

  function isTopazPrerequisitesReady(task) {
    if (!isTopazTask(task)) return true;
    const upstreamIds = getUpstreamNodeIds(task.nodeId);
    if (upstreamIds.size) {
      const depsFromEdge = state.tasks.filter(
        (t) =>
          t &&
          t.groupId === task.groupId &&
          t.enabled !== false &&
          upstreamIds.has(t.nodeId) &&
          (isLikelyVideoProducerTask(t) || t.nodeId !== task.nodeId)
      );
      if (depsFromEdge.length) return depsFromEdge.every((t) => t.status === STATUS.COMPLETED);
    }

    const thisX = getTaskNodeX(task);
    if (Number.isFinite(thisX)) {
      const depsByPos = state.tasks.filter(
        (t) =>
          t &&
          t.groupId === task.groupId &&
          t.enabled !== false &&
          isLikelyVideoProducerTask(t) &&
          getTaskNodeX(t) < thisX - 4
      );
      if (depsByPos.length) return depsByPos.every((t) => t.status === STATUS.COMPLETED);
    }

    const idx = state.tasks.indexOf(task);
    if (idx > 0) {
      const depsByOrder = state.tasks
        .slice(0, idx)
        .filter((t) => t && t.groupId === task.groupId && t.enabled !== false && isLikelyVideoProducerTask(t));
      if (depsByOrder.length) return depsByOrder.every((t) => t.status === STATUS.COMPLETED);
    }
    return true;
  }

  function getActiveGroupIdsOrdered() {
    ensureGroupIntegrity();
    const groups = [...state.taskGroups].sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const ids = [];
    for (const group of groups) {
      const hasActive = state.tasks.some(
        (task) => task.groupId === group.id && isTaskActiveChecked(task) && canTaskRunInCurrentCanvas(task)
      );
      if (hasActive) ids.push(group.id);
    }
    return ids;
  }

  function getExecutableGroupId() {
    const ids = getActiveGroupIdsOrdered();
    return ids.length ? ids[0] : "";
  }

  function getGroupName(groupId) {
    const g = state.taskGroups.find((item) => item.id === groupId);
    return g ? g.name : "\u4efb\u52a1\u7ec4";
  }

  function getGroupedTasksForRender() {
    ensureGroupIntegrity();
    const byId = new Map();
    const taskOrder = new Map();
    state.tasks.forEach((task, index) => {
      if (!task || !task.taskId) return;
      taskOrder.set(task.taskId, index);
    });
    for (const group of state.taskGroups) {
      byId.set(group.id, {
        id: group.id,
        name: group.name,
        order: group.order,
        sourceInstanceId: String(group.sourceInstanceId || "").trim(),
        sourceWindowLabel: resolveSourceLabel(String(group.sourceInstanceId || "").trim(), group.sourceWindowLabel || ""),
        createdAt: Number(group.createdAt || 0),
        pageLabel: String(group.pageLabel || ""),
        tasks: []
      });
    }
    for (const task of state.tasks) {
      const gid = task.groupId || getDefaultGroupId();
      if (!byId.has(gid)) {
        byId.set(gid, {
          id: gid,
          name: "\u4efb\u52a1\u7ec4",
          order: 9999,
          sourceInstanceId: String(task.sourceInstanceId || "").trim(),
          sourceWindowLabel: resolveSourceLabel(String(task.sourceInstanceId || "").trim(), task.sourceWindowLabel || ""),
          createdAt: Number(task.createdAt || 0),
          pageLabel: String(task.pageLabel || ""),
          tasks: []
        });
      }
      byId.get(gid).tasks.push(task);
    }
    const grouped = Array.from(byId.values()).sort((a, b) => {
      const orderDiff = Number(a.order || 0) - Number(b.order || 0);
      if (orderDiff !== 0) return orderDiff;
      return compareTaskGroupByCreationOrder(a, b);
    });

    for (const group of grouped) {
      group.tasks = group.tasks.slice().sort((a, b) => {
        const aCreated = Number(a && a.createdAt ? a.createdAt : 0);
        const bCreated = Number(b && b.createdAt ? b.createdAt : 0);
        if (aCreated > 0 && bCreated > 0 && aCreated !== bCreated) return aCreated - bCreated;
        const aOrder = a && a.taskId && taskOrder.has(a.taskId) ? taskOrder.get(a.taskId) : 0;
        const bOrder = b && b.taskId && taskOrder.has(b.taskId) ? taskOrder.get(b.taskId) : 0;
        return aOrder - bOrder;
      });
    }
    return grouped;
  }

  function getLocalTaskGroupsOrdered() {
    ensureGroupIntegrity();
    return state.taskGroups
      .filter((group) => group && isOwnedByCurrentWindow(group))
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  }

  function getSelectableTaskGroupsOrdered(options) {
    const opts = options && typeof options === "object" ? options : {};
    const localOnly = opts.localOnly !== false;
    ensureGroupIntegrity();
    return state.taskGroups
      .filter((group) => group && group.id && (!localOnly || isOwnedByCurrentWindow(group)))
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  }

  function buildOutputPathDisplay() {
    const manual = String(state.outputPathDisplay || "").trim();
    if (manual) return manual;
    if (runtime.pickedDirHandle) {
      return runtime.pickedDirName || "\u672a\u547d\u540d\u76ee\u5f55";
    }
    return "\u6d4f\u89c8\u5668\u9ed8\u8ba4\u4e0b\u8f7d\u76ee\u5f55";
  }

  function parseOutputPathInput(value) {
    const raw = String(value || "").trim();
    return raw;
  }

  function isLikelyAbsolutePath(value) {
    const raw = String(value || "").trim();
    if (!raw) return false;
    if (/^[a-zA-Z]:[\\/]/.test(raw)) return true;
    if (/^\\\\[^\\]+\\[^\\]+/.test(raw)) return true;
    if (raw.startsWith("/")) return true;
    return false;
  }

  function refreshOutputPathField() {
    const outputPath = buildOutputPathDisplay();
    refs.outputFolder.value = outputPath;
    refs.outputFolder.title = outputPath;
  }

  async function openOutputDirectory() {
    if (!state.autoDownload) {
      log("\u8bf7\u5148\u5f00\u542f\u201c\u81ea\u52a8\u4e0b\u8f7d\u201d\u3002");
      return;
    }
    if (runtime.pickedDirHandle && typeof window.showDirectoryPicker === "function") {
      try {
        await window.showDirectoryPicker({ mode: "readwrite", startIn: runtime.pickedDirHandle });
        log("\u5df2\u6253\u5f00\u76ee\u5f55\u9009\u62e9\u5668\uff0c\u8bf7\u5728\u5f39\u7a97\u4e2d\u5b9a\u4f4d\u76ee\u5f55\u3002");
      } catch (err) {
        if (err && err.name !== "AbortError") {
          log(`\u6253\u5f00\u8f93\u51fa\u8def\u5f84\u5931\u8d25\uff1a${err.message || err}`);
        }
      }
      return;
    }
    const result = await requestOpenDefaultDownloadFolder();
    if (result.ok) {
      log("\u5df2\u6253\u5f00\u6d4f\u89c8\u5668\u9ed8\u8ba4\u4e0b\u8f7d\u76ee\u5f55\u3002");
    } else {
      log(`\u6253\u5f00\u8f93\u51fa\u8def\u5f84\u5931\u8d25\uff1a${result.error || "\u672a\u77e5\u9519\u8bef"}`);
    }
  }

  function requestOpenDefaultDownloadFolder() {
    return new Promise((resolve) => {
      if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
        resolve({ ok: false, error: "chrome runtime unavailable" });
        return;
      }
      chrome.runtime.sendMessage({ type: "RUNWAY_QUEUE_OPEN_DOWNLOAD_DIR" }, (response) => {
        const err = chrome.runtime.lastError;
        if (err) {
          resolve({ ok: false, error: err.message || "runtime error" });
          return;
        }
        resolve(response || { ok: false, error: "no response" });
      });
    });
  }

  function createGroupPickerModal() {
    const modal = document.createElement("section");
    modal.id = "rq-group-picker-modal";
    modal.className = "rq-group-picker-modal rq-hidden";
    modal.innerHTML = `
      <div class="rq-group-picker-panel">
        <div class="rq-group-picker-head">
          <div class="rq-group-picker-title">\u9009\u62e9\u4efb\u52a1\u7ec4</div>
          <button id="rq-group-picker-close" class="rq-btn" type="button">\u5173\u95ed</button>
        </div>
        <div id="rq-group-picker-tip" class="rq-dir-tip"></div>
        <div id="rq-group-picker-list" class="rq-group-picker-list"></div>
        <div class="rq-row">
          <button id="rq-group-picker-new-group" class="rq-btn" type="button">\u65b0\u5efa\u4efb\u52a1\u7ec4</button>
          <button id="rq-group-picker-add" class="rq-btn rq-btn-primary" type="button">\u6dfb\u52a0\u5230\u9009\u4e2d\u4efb\u52a1\u7ec4</button>
          <button id="rq-group-picker-remove-dup" class="rq-btn" type="button">\u5220\u9664\u5f53\u524d\u7ec4\u91cd\u590d\u4efb\u52a1</button>
          <button id="rq-group-picker-cancel" class="rq-btn" type="button">\u53d6\u6d88</button>
        </div>
      </div>
    `;
    document.documentElement.appendChild(modal);

    refs.groupPickerModal = modal;
    refs.groupPickerCloseBtn = modal.querySelector("#rq-group-picker-close");
    refs.groupPickerTip = modal.querySelector("#rq-group-picker-tip");
    refs.groupPickerList = modal.querySelector("#rq-group-picker-list");
    refs.groupPickerNewGroupBtn = modal.querySelector("#rq-group-picker-new-group");
    refs.groupPickerAddBtn = modal.querySelector("#rq-group-picker-add");
    refs.groupPickerRemoveDupBtn = modal.querySelector("#rq-group-picker-remove-dup");
    refs.groupPickerCancelBtn = modal.querySelector("#rq-group-picker-cancel");
  }

  function openGroupPickerModal(nodes, sourceLabel) {
    ensureGroupIntegrity();
    runtime.pendingAddNodes = Array.isArray(nodes) ? nodes.slice() : [];
    runtime.pendingAddSource = sourceLabel || "\u6dfb\u52a0\u4efb\u52a1";
    runtime.pendingAddGroupId = "";
    runtime.groupPickerVisible = true;
    refs.groupPickerModal.classList.remove("rq-hidden");
    renderGroupPickerModal();
    log(`${runtime.pendingAddSource}\uff1a\u68c0\u6d4b\u5230\u591a\u4e2a\u4efb\u52a1\u7ec4\uff0c\u8bf7\u5728\u5f39\u7a97\u4e2d\u9009\u62e9\u76ee\u6807\u4efb\u52a1\u7ec4\u3002`);
  }

  function closeGroupPickerModal() {
    runtime.groupPickerVisible = false;
    runtime.pendingAddNodes = [];
    runtime.pendingAddSource = "";
    runtime.pendingAddGroupId = "";
    refs.groupPickerModal.classList.add("rq-hidden");
  }

  function renderGroupPickerModal() {
    ensureGroupIntegrity();
    const groups = getSelectableTaskGroupsOrdered({ localOnly: true });
    if (!groups.length) {
      refs.groupPickerList.innerHTML = "";
      refs.groupPickerTip.textContent = "\u6682\u65e0\u53ef\u9009\u4efb\u52a1\u7ec4\u3002";
      return;
    }

    if (!runtime.pendingAddGroupId || !groups.some((g) => g.id === runtime.pendingAddGroupId)) {
      runtime.pendingAddGroupId = groups[0].id;
    }

    refs.groupPickerTip.textContent = `\u5f85\u6dfb\u52a0\u4efb\u52a1\uff1a${runtime.pendingAddNodes.length} \u4e2a`;
    refs.groupPickerList.innerHTML = "";

    groups.forEach((group) => {
      const row = document.createElement("label");
      row.className = "rq-group-picker-item";
      row.innerHTML = `
        <input type="radio" name="rq-group-picker-radio" value="${escapeHtml(group.id)}" ${
          group.id === runtime.pendingAddGroupId ? "checked" : ""
        } />
        <span>${escapeHtml(group.name)}</span>
      `;
      const input = row.querySelector("input");
      input.addEventListener("change", () => {
        runtime.pendingAddGroupId = group.id;
      });
      refs.groupPickerList.appendChild(row);
    });
  }

  async function createGroupFromPickerModal() {
    await syncTaskGroupsBeforeCreateGroup();
    ensureGroupIntegrity();
    const group = createTaskGroup();
    runtime.pendingAddGroupId = group.id;
    persistState();
    renderTaskList();
    renderGroupPickerModal();
    log(`\u5df2\u521b\u5efa ${group.name}\u3002`);
  }

  function confirmAddToSelectedGroup() {
    ensureGroupIntegrity();
    const groupId = runtime.pendingAddGroupId;
    if (!groupId) {
      log("\u8bf7\u5148\u9009\u62e9\u4e00\u4e2a\u4efb\u52a1\u7ec4\u3002");
      return;
    }
    const nodes = Array.isArray(runtime.pendingAddNodes) ? runtime.pendingAddNodes.slice() : [];
    if (!nodes.length) {
      closeGroupPickerModal();
      return;
    }

    const duplicated = nodes.filter((node) =>
      state.tasks.some((t) => t.groupId === groupId && t.nodeId === node.nodeId)
    );
    let toAdd = nodes;
    if (duplicated.length) {
      const names = duplicated
        .slice(0, 6)
        .map((n) => n.name)
        .join("\u3001");
      const ok = window.confirm(
        `\u9009\u4e2d\u4efb\u52a1\u7ec4\u4e2d\u5df2\u6709 ${duplicated.length} \u4e2a\u91cd\u590d\u4efb\u52a1\uff1a${names}\u3002\u5c06\u81ea\u52a8\u8fc7\u6ee4\u91cd\u590d\u9879\uff0c\u662f\u5426\u7ee7\u7eed\uff1f`
      );
      if (!ok) return;
      const dupIds = new Set(duplicated.map((n) => n.nodeId));
      toAdd = nodes.filter((n) => !dupIds.has(n.nodeId));
    }

    const added = addTasks(toAdd, { groupId, allowCrossGroupDuplicate: true, askCrossGroupDuplicate: false });
    renderTaskList();
    if (added > 0) scrollTaskListToLatest();
    log(`${runtime.pendingAddSource || "\u6dfb\u52a0\u4efb\u52a1"}\uff1a\u5df2\u6dfb\u52a0 ${added} \u4e2a\u5230 ${getGroupName(groupId)}\u3002`);
    closeGroupPickerModal();
  }

  function removeDuplicatesForSelectedGroup() {
    const groupId = runtime.pendingAddGroupId;
    if (!groupId) {
      log("\u8bf7\u5148\u9009\u62e9\u4e00\u4e2a\u4efb\u52a1\u7ec4\u3002");
      return;
    }
    const removed = removeDuplicateTasksInGroup(groupId);
    renderTaskList();
    renderGroupPickerModal();
    log(removed > 0 ? `\u5df2\u4ece ${getGroupName(groupId)} \u5220\u9664 ${removed} \u4e2a\u91cd\u590d\u4efb\u52a1\u3002` : `${getGroupName(groupId)} \u6ca1\u6709\u91cd\u590d\u4efb\u52a1\u3002`);
  }

  function removeDuplicateTasksInGroup(groupId) {
    if (!groupId) return 0;
    const seen = new Set();
    let removed = 0;
    const next = [];
    for (const task of state.tasks) {
      if (task.groupId !== groupId) {
        next.push(task);
        continue;
      }
      if (seen.has(task.nodeId)) {
        removed += 1;
        continue;
      }
      seen.add(task.nodeId);
      next.push(task);
    }
    if (removed > 0) {
      state.tasks = next;
      cleanupGroups();
      persistState();
    }
    return removed;
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createDraftModal() {
    const modal = document.createElement("section");
    modal.id = "rq-draft-modal";
    modal.className = "rq-draft-modal rq-hidden";
    modal.innerHTML = `
      <div class="rq-draft-panel">
        <div class="rq-draft-head">
          <div class="rq-draft-title">\u65b0\u589e\u4efb\u52a1\u7ec4</div>
          <button id="rq-draft-close" class="rq-btn" type="button">\u5173\u95ed</button>
        </div>
        <div class="rq-row">
          <button id="rq-draft-selected" class="rq-btn" type="button">\u83b7\u53d6\u6846\u9009\u4efb\u52a1</button>
          <button id="rq-draft-clear" class="rq-btn rq-btn-danger" type="button">\u6e05\u7a7a\u5217\u8868</button>
        </div>
        <div class="rq-row">
          <button id="rq-draft-check-all" class="rq-btn" type="button">\u5168\u9009</button>
          <button id="rq-draft-uncheck-all" class="rq-btn" type="button">\u5168\u4e0d\u9009</button>
        </div>
        <div id="rq-draft-list" class="rq-draft-list"></div>
        <div class="rq-row">
          <button id="rq-draft-create-group" class="rq-btn rq-btn-primary" type="button">\u6dfb\u52a0\u65b0\u7684\u4efb\u52a1\u7ec4</button>
        </div>
      </div>
    `;
    document.documentElement.appendChild(modal);

    refs.draftModal = modal;
    refs.draftCloseBtn = modal.querySelector("#rq-draft-close");
    refs.draftSelectedBtn = modal.querySelector("#rq-draft-selected");
    refs.draftClearBtn = modal.querySelector("#rq-draft-clear");
    refs.draftCheckAllBtn = modal.querySelector("#rq-draft-check-all");
    refs.draftUncheckAllBtn = modal.querySelector("#rq-draft-uncheck-all");
    refs.draftCreateGroupBtn = modal.querySelector("#rq-draft-create-group");
    refs.draftList = modal.querySelector("#rq-draft-list");
  }

  function bindDraftEvents() {
    refs.draftCloseBtn.addEventListener("click", closeDraftModal);

    refs.draftSelectedBtn.addEventListener("click", () => {
      const nodes = discoverNodes({ selectedOnly: true, strictModelOnly: true });
      const added = addTasksToDraft(nodes);
      renderDraftList();
      log(`\u65b0\u4efb\u52a1\u7ec4\u8349\u7a3f\u5df2\u65b0\u589e ${added} \u4e2a\u6846\u9009\u4efb\u52a1\u3002`);
    });

    refs.draftClearBtn.addEventListener("click", () => {
      runtime.draftTasks = [];
      renderDraftList();
      log("\u5df2\u6e05\u7a7a\u65b0\u4efb\u52a1\u7ec4\u8349\u7a3f\u3002");
    });

    refs.draftCheckAllBtn.addEventListener("click", () => {
      runtime.draftTasks.forEach((task) => {
        task.enabled = true;
      });
      renderDraftList();
    });

    refs.draftUncheckAllBtn.addEventListener("click", () => {
      runtime.draftTasks.forEach((task) => {
        task.enabled = false;
      });
      renderDraftList();
    });

    refs.draftCreateGroupBtn.addEventListener("click", () => {
      commitDraftToNewGroup().catch((err) => {
        log(`\u521b\u5efa\u4efb\u52a1\u7ec4\u5931\u8d25\uff1a${err && err.message ? err.message : err}`);
      });
    });
  }

  function openDraftModal() {
    runtime.draftVisible = true;
    refs.draftModal.classList.remove("rq-hidden");
  }

  function closeDraftModal() {
    runtime.draftVisible = false;
    refs.draftModal.classList.add("rq-hidden");
  }

  function addTasksToDraft(nodes) {
    if (!nodes.length) return 0;
    const draftIds = new Set(runtime.draftTasks.map((t) => t.nodeId));
    const existingIds = new Set(state.tasks.map((t) => t.nodeId));
    const duplicatedInOtherGroups = nodes.filter((n) => n.nodeId && existingIds.has(n.nodeId));
    let allowDup = true;
    if (duplicatedInOtherGroups.length) {
      const tipNames = duplicatedInOtherGroups
        .slice(0, 6)
        .map((n) => n.name)
        .join("\u3001");
      allowDup = window.confirm(
        `\u68c0\u6d4b\u5230 ${duplicatedInOtherGroups.length} \u4e2a\u8282\u70b9\u5df2\u5728\u5176\u4ed6\u4efb\u52a1\u7ec4\uff1a${tipNames}\u3002\u662f\u5426\u4ecd\u52a0\u5165\u65b0\u4efb\u52a1\u7ec4\uff1f`
      );
    }

    let added = 0;
    for (const node of nodes) {
      if (!node.nodeId || draftIds.has(node.nodeId)) continue;
      if (!allowDup && existingIds.has(node.nodeId)) continue;
      runtime.draftTasks.push({
        nodeId: node.nodeId,
        name: node.name || `\u8282\u70b9_${node.nodeId.slice(0, 8)}`,
        modelName: normalizeModelName(node.modelName || ""),
        modelKind: normalizeModelKind(node.modelKind || ""),
        enabled: true
      });
      draftIds.add(node.nodeId);
      added += 1;
    }
    return added;
  }

  function renderDraftList() {
    refs.draftList.innerHTML = "";
    if (!runtime.draftTasks.length) {
      const empty = document.createElement("div");
      empty.className = "rq-task-item";
      empty.textContent = "\u8349\u7a3f\u6682\u65e0\u4efb\u52a1\u3002";
      refs.draftList.appendChild(empty);
      return;
    }

    runtime.draftTasks.forEach((task, idx) => {
      const row = document.createElement("div");
      row.className = "rq-task-item";

      const left = document.createElement("div");
      left.className = "rq-task-left";
      const checkWrap = document.createElement("label");
      checkWrap.className = "rq-task-check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = task.enabled !== false;
      cb.addEventListener("change", () => {
        task.enabled = cb.checked;
      });
      checkWrap.appendChild(cb);
      left.appendChild(checkWrap);

      const info = document.createElement("div");
      const name = document.createElement("div");
      name.className = "rq-task-name";
      name.textContent = `${idx + 1}. ${task.name}`;
      const meta = document.createElement("div");
      meta.className = "rq-task-meta";
      meta.textContent = getTaskModelDisplayLabel(task);
      info.appendChild(name);
      info.appendChild(meta);
      left.appendChild(info);

      const right = document.createElement("div");
      const del = document.createElement("button");
      del.type = "button";
      del.className = "rq-btn";
      del.textContent = "\u5220\u9664";
      del.addEventListener("click", () => {
        runtime.draftTasks.splice(idx, 1);
        renderDraftList();
      });
      right.appendChild(del);

      row.appendChild(left);
      row.appendChild(right);
      refs.draftList.appendChild(row);
    });
  }

  async function commitDraftToNewGroup() {
    const selected = runtime.draftTasks.filter((t) => t.enabled !== false);
    if (!selected.length) {
      log("\u8bf7\u5148\u5728\u65b0\u4efb\u52a1\u7ec4\u4e2d\u81f3\u5c11\u52fe\u9009\u4e00\u4e2a\u4efb\u52a1\u3002");
      return;
    }

    await syncTaskGroupsBeforeCreateGroup();
    ensureGroupIntegrity();
    const group = createTaskGroup();
    const groupId = group.id;
    const groupName = group.name;

    const nodes = selected.map((t) => ({
      nodeId: t.nodeId,
      name: t.name,
      modelName: t.modelName,
      modelKind: t.modelKind
    }));
    const added = addTasks(nodes, { groupId, allowCrossGroupDuplicate: true, askCrossGroupDuplicate: false });
    sortTaskGroupsByCreationOrder();

    runtime.draftTasks = [];
    persistState();
    renderTaskList();
    renderDraftList();
    log(`\u5df2\u65b0\u589e ${groupName}\uff0c\u5171 ${added} \u4e2a\u4efb\u52a1\u3002`);
  }

  async function startQueue(options) {
    if (runtime.isRunning) return;
    const opts = options && typeof options === "object" ? options : {};
    const ownedOnly = Boolean(opts.ownedOnly);
    const trigger = String(opts.trigger || "manual");
    ensureGroupIntegrity();
    if (!state.tasks.length) {
      log("\u4efb\u52a1\u5217\u8868\u4e3a\u7a7a\u3002");
      return;
    }

    for (const task of state.tasks) {
      if (ownedOnly && !isOwnedByCurrentWindow(task)) continue;
      if (task && (task.status === STATUS.ERROR || task.status === STATUS.TEXT_TOO_LONG)) {
        task.enabled = true;
      }
    }

    const checkedTasks = state.tasks.filter((t) => t.enabled !== false && (!ownedOnly || isOwnedByCurrentWindow(t)));
    if (!checkedTasks.length) {
      if (ownedOnly) {
        log("\u672c\u7a97\u53e3\u6682\u65e0\u53ef\u63a5\u529b\u8fd0\u884c\u4efb\u52a1\u3002");
      } else {
        log("\u8bf7\u81f3\u5c11\u52fe\u9009\u4e00\u4e2a\u4efb\u52a1\u3002");
      }
      return;
    }

    for (const task of checkedTasks) {
      const resetRepeatProgress =
        task.status === STATUS.COMPLETED || task.status === STATUS.ERROR || task.status === STATUS.TEXT_TOO_LONG;
      prepareTaskForFreshRun(task, resetRepeatProgress);
    }

    runtime.isRunning = true;
    runtime.queueOwnedOnly = ownedOnly;
    runtime.stopRequested = false;
    runtime.appendGroupId = "";
    runtime.activeExecGroupId = "";
    runtime.runToken = Date.now();
    runtime.nodeSubmitCooldowns = {};
    runtime.downloadedInThisRun = 0;
    runtime.downloadNameCounters = {};
    runtime.runStartedAt = Date.now();
    runtime.completedNodeIdsForDownload = new Set();
    runtime.preRunAssetKeys = new Set(collectAssetLinks().map((item) => item.key));
    for (const task of checkedTasks) {
      task.runToken = runtime.runToken;
      task.runAccepted = false;
      task.assetKeysBeforeRun = [];
      task.globalAssetKeysBeforeRun = [];
    }
    renderRunButtons();
    renderTaskList();

    if (FORCE_SEQUENTIAL_MODE) {
      log(`\u961f\u5217\u5df2\u5f00\u59cb\uff1a\u5df2\u52fe\u9009 ${checkedTasks.length} \u4e2a\uff0c\u5df2\u542f\u7528\u987a\u5e8f\u8fd0\u884c\u6a21\u5f0f\u3002`);
    } else {
      if (ownedOnly) {
        log(`\u961f\u5217\u63a5\u529b\u5f00\u59cb\uff1a\u672c\u7a97\u53e3\u4efb\u52a1 ${checkedTasks.length} \u4e2a\uff0c\u5e76\u53d1 ${state.maxConcurrency}\u3002`);
      } else {
        log(`\u961f\u5217\u5df2\u5f00\u59cb\uff1a\u5df2\u52fe\u9009 ${checkedTasks.length} \u4e2a\uff0c\u5e76\u53d1 ${state.maxConcurrency}\u3002`);
      }
    }

    if (!ownedOnly && trigger !== "handoff") {
      try {
        const kickoffTargets = await dispatchRunHandoffToSources("queue-start");
        if (kickoffTargets > 0) {
          log(`\u5df2\u901a\u77e5 ${kickoffTargets} \u4e2a\u6765\u6e90\u7a97\u53e3\u540c\u6b65\u5f00\u59cb\u8fd0\u884c\u3002`);
        }
      } catch (err) {
        console.warn("[RunwayQueue] dispatch kickoff handoff failed", err);
      }
    }
    startDownloadMonitor();

    try {
      while (!runtime.stopRequested) {
        const execGroupId = getExecutableGroupId();
        if (execGroupId && execGroupId !== runtime.activeExecGroupId) {
          runtime.activeExecGroupId = execGroupId;
          log(`\u5f53\u524d\u6267\u884c\u4efb\u52a1\u7ec4\uff1a${getGroupName(execGroupId)}`);
        }
        if (!execGroupId) runtime.activeExecGroupId = "";

        syncCheckedTaskStates();
        await updateRunningTasks();
        await submitReadyTasks();

        if (!hasActiveCheckedTasks()) break;

        renderTaskList();
        persistState();
        await sleep(1000);
      }
    } finally {
      await monitorDownloadTick("final");
      stopDownloadMonitor();

      let handoffCount = 0;
      if (!runtime.stopRequested && trigger !== "handoff") {
        try {
          handoffCount = await dispatchRunHandoffToSources("local-complete");
        } catch (err) {
          console.warn("[RunwayQueue] dispatch handoff failed", err);
        }
      }

      runtime.isRunning = false;
      runtime.queueOwnedOnly = false;
      runtime.runToken = 0;
      runtime.nodeSubmitCooldowns = {};
      runtime.runStartedAt = 0;
      runtime.preRunAssetKeys = new Set();
      runtime.completedNodeIdsForDownload = new Set();
      runtime.downloadNameCounters = {};
      if (runtime.statusTickTimer) {
        clearInterval(runtime.statusTickTimer);
        runtime.statusTickTimer = null;
      }
      renderRunButtons();
      renderTaskList();
      persistState();

      if (runtime.stopRequested) {
        log("\u961f\u5217\u5df2\u505c\u6b62\u3002");
      } else {
        if (handoffCount > 0) {
          log(`\u672c\u7a97\u53e3\u4efb\u52a1\u5df2\u5b8c\u6210\uff0c\u5df2\u901a\u77e5 ${handoffCount} \u4e2a\u6765\u6e90\u7a97\u53e3\u63a5\u529b\u8fd0\u884c\u3002`);
        }
        log(`\u961f\u5217\u5b8c\u6210\uff0c\u672c\u6b21\u81ea\u52a8\u4e0b\u8f7d ${runtime.downloadedInThisRun} \u4e2a\u6587\u4ef6\u3002`);
      }
    }
  }

  function hasActiveCheckedTasks() {
    return getActiveGroupIdsOrdered().length > 0;
  }

  function syncCheckedTaskStates() {
    for (const task of state.tasks) {
      if (!isTaskActiveChecked(task) && task.status !== STATUS.COMPLETED) continue;
      if (task.status === STATUS.COMPLETED) continue;

      if (isTopazTask(task) && !isTopazPrerequisitesReady(task)) {
        freezeTaskRunDuration(task);
        task.status = STATUS.WAIT_UPSTREAM;
        task.retryAt = 0;
        task.lastError = "";
        continue;
      }
      if (task.status !== STATUS.RUNNING) continue;
      ensureTaskRunStarted(task);
    }
  }

  async function updateRunningTasks() {
    const runningTasks = state.tasks.filter((t) => isTaskActiveChecked(t) && t.status === STATUS.RUNNING);
    const runningCountNow = runningTasks.length;
    for (const task of runningTasks) {
      if (isTopazTask(task) && !isTopazPrerequisitesReady(task)) {
        freezeTaskRunDuration(task);
        task.status = STATUS.WAIT_UPSTREAM;
        task.retryAt = 0;
        task.lastError = "";
        continue;
      }
      const nodeEl = findNodeElement(task);
      const stateByNode = detectNodeRunState(task, nodeEl, { includeGlobalToast: true });
      const elapsed = Date.now() - Number(task.startedAt || Date.now());

      if (stateByNode === STATUS.RUNNING) {
        task.runAccepted = true;
        if (!task.runFirstAcceptedAt) task.runFirstAcceptedAt = Date.now();
        ensureTaskRunStarted(task);
        task.timeoutDefers = 0;
        continue;
      }
      if (stateByNode === STATUS.COMPLETED) {
        if (!shouldConfirmCompleted(task, nodeEl, elapsed)) {
          continue;
        }
        setTaskCompleted(task);
        continue;
      }
      if (stateByNode === STATUS.RETRY_WAIT) {
        setTaskQueued(task, "too many tasks running", THROTTLE_RECHECK_MS);
        continue;
      }
      if (stateByNode === STATUS.TEXT_TOO_LONG) {
        const reason = getNodeErrorReason(nodeEl, { includeGlobalToast: true });
        setTaskTextTooLong(task, reason);
        continue;
      }
      if (stateByNode === STATUS.ERROR) {
        const reason = getNodeErrorReason(nodeEl, { includeGlobalToast: true });
        if (isThrottleReason(reason)) {
          setTaskQueued(task, reason, THROTTLE_RECHECK_MS);
          continue;
        }
        if (isDefinitiveTaskError(reason)) {
          if (!task.runAccepted) {
            setTaskQueued(task, "waiting fresh rerun", 3000);
            continue;
          }
          if (!hasAttemptedThisRun(task)) {
            setTaskQueued(task, "waiting fresh rerun", 3000);
            continue;
          }
          setTaskError(task, reason);
        } else {
          if (elapsed < RUN_CONFIRM_GRACE_MS) continue;
          setTaskQueued(task, reason || "node state unclear", 5000);
        }
        continue;
      }

      const runBtn = findRunButtonForTask(task, nodeEl);
      if (runBtn && isControlDisabled(runBtn)) continue;
      if (elapsed < RUN_CONFIRM_GRACE_MS) continue;

      if (runBtn && !isControlDisabled(runBtn) && elapsed >= Math.max(12000, state.runIntervalSec * 2000) && shouldConfirmCompleted(task, nodeEl, elapsed)) {
        if (isTopazTask(task)) {
          freezeTaskRunDuration(task);
          task.status = STATUS.WAIT_UPSTREAM;
          task.retryAt = 0;
          task.lastError = "";
          continue;
        }
        setTaskCompleted(task);
        continue;
      }

      if (elapsed > state.timeoutSec * 1000) {
        if (shouldConfirmCompleted(task, nodeEl, elapsed)) {
          setTaskCompleted(task);
          continue;
        }
        if (task.runAccepted) {
          task.timeoutDefers = Number(task.timeoutDefers || 0) + 1;
          if (task.timeoutDefers <= 3) {
            freezeTaskRunDuration(task);
            ensureTaskRunStarted(task);
            task.lastError = "timeout waiting confirmation";
            persistState();
            renderTaskList();
            log(`任务已超时，继续观察不重跑：${task.name}（第${task.timeoutDefers}次延迟）`);
            continue;
          }
          setTaskError(task, "timeout");
          continue;
        }
        setTaskRetry(task, "timeout", 5000);
      }
    }
  }

  async function submitReadyTasks() {
    const runningCount = state.tasks.filter((t) => isTaskActiveChecked(t) && t.status === STATUS.RUNNING).length;
    const runningNodeIds = new Set(
      state.tasks
        .filter((t) => t && t.status === STATUS.RUNNING && t.nodeId)
        .map((t) => String(t.nodeId))
    );
    let slots = FORCE_SEQUENTIAL_MODE
      ? Math.max(0, 1 - runningCount)
      : clampInt(state.maxConcurrency, 2, 1, MAX_CONCURRENCY_CAP) - runningCount;
    if (slots <= 0) return;

    const execGroupId = getExecutableGroupId();
    if (!execGroupId) return;

    const now = Date.now();
    const orderedGroupTasks = state.tasks
      .map((task, index) => ({ task, index }))
      .filter(({ task }) => task && task.groupId === execGroupId && isTaskActiveChecked(task))
      .sort((a, b) => {
        const taskA = a.task;
        const taskB = b.task;
        const doneA = getTaskRepeatDone(taskA, getTaskRepeatTarget(taskA));
        const doneB = getTaskRepeatDone(taskB, getTaskRepeatTarget(taskB));
        if (doneA !== doneB) return doneA - doneB;
        const statusA = String(taskA && taskA.status ? taskA.status : "");
        const statusB = String(taskB && taskB.status ? taskB.status : "");
        const statusWeight = (status) => {
          if (status === STATUS.PENDING) return 0;
          if (status === STATUS.WAIT_UPSTREAM || status === STATUS.RETRY_WAIT) return 1;
          if (status === STATUS.RUNNING) return 2;
          return 3;
        };
        const wA = statusWeight(statusA);
        const wB = statusWeight(statusB);
        if (wA !== wB) return wA - wB;
        return a.index - b.index;
      })
      .map((item) => item.task);
    const dispatchQueue = [];
    const dispatchNodeIds = new Set();
    for (const task of orderedGroupTasks) {
      if (!task || runtime.stopRequested) break;
      if (task.status === STATUS.COMPLETED || task.status === STATUS.ERROR || task.status === STATUS.TEXT_TOO_LONG)
        continue;
      if (task.status === STATUS.RUNNING) continue;
      const nodeId = String(task.nodeId || "");
      if (nodeId && (runningNodeIds.has(nodeId) || dispatchNodeIds.has(nodeId))) continue;

      if (!canTaskRunInCurrentCanvas(task)) {
        if (!isOwnedByCurrentWindow(task)) {
          const waitingSource =
            task.status === STATUS.WAIT_UPSTREAM &&
            Number(task.retryAt || 0) > now &&
            String(task.lastError || "").toLowerCase().includes("source window");
          if (!waitingSource) {
            setTaskQueued(task, "waiting source window run", QUEUE_RECHECK_MS);
          }
          continue;
        }
        const waitingRetry =
          task.status === STATUS.RETRY_WAIT &&
          Number(task.retryAt || 0) > now &&
          String(task.lastError || "").toLowerCase().includes("node not found");
        if (!waitingRetry) {
          setTaskRetry(task, "node not found", 5000);
        }
        continue;
      }

      if (getNodeSubmitCooldownLeftMs(task) > 0) continue;
      if (isTopazTask(task) && !isTopazPrerequisitesReady(task)) continue;

      if (task.status === STATUS.WAIT_UPSTREAM || task.status === STATUS.RETRY_WAIT) {
        const retryAt = Number(task.retryAt || 0);
        const isThrottleQueued = isThrottleReason(task.lastError || "");
        // For account throttling, don't hard-wait countdown once no job is running:
        // retry immediately after current running jobs finish.
        if (isThrottleQueued) {
          if (runningCount > 0) continue;
        } else if (retryAt > now) {
          continue;
        }
      } else if (task.status !== STATUS.PENDING) {
        continue;
      }

      if (slots <= 0) break;
      dispatchQueue.push(task);
      if (nodeId) dispatchNodeIds.add(nodeId);
      slots -= 1;
    }
    if (!dispatchQueue.length) return;

    for (const task of dispatchQueue) {
      if (!task || runtime.stopRequested) break;
      await trySubmitTask(task);
      await sleep(Math.max(1000, state.runIntervalSec * 1000));
    }
  }

  function getNextSequentialReadyTask(execGroupId, nowMs) {
    for (const task of state.tasks) {
      if (!task || task.groupId !== execGroupId) continue;
      if (task.enabled === false) continue;
      if (getNodeSubmitCooldownLeftMs(task) > 0) return null;
      if (
        task.status === STATUS.COMPLETED ||
        task.status === STATUS.ERROR ||
        task.status === STATUS.TEXT_TOO_LONG ||
        task.status === STATUS.RUNNING
      )
        continue;

      if (isTopazTask(task) && !isTopazPrerequisitesReady(task)) {
        return null;
      }
      if (task.status === STATUS.PENDING) return task;

      if (task.status === STATUS.WAIT_UPSTREAM || task.status === STATUS.RETRY_WAIT) {
        const retryAt = Number(task.retryAt || 0);
        if (retryAt > nowMs) return null;
        return task;
      }

      return null;
    }
    return null;
  }

  function hasAttemptedThisRun(task) {
    if (!task) return false;
    const attempts = Number(task.attemptsThisRun || 0);
    if (attempts <= 0) return false;
    if (!runtime.runToken) return true;
    return Number(task.runToken || 0) === Number(runtime.runToken);
  }

  function getNodeSubmitCooldownLeftMs(task) {
    if (!task || !task.nodeId) return 0;
    const key = String(task.nodeId);
    const expiresAt = Number(runtime.nodeSubmitCooldowns[key] || 0);
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) return 0;
    const left = expiresAt - Date.now();
    if (left <= 0) {
      delete runtime.nodeSubmitCooldowns[key];
      return 0;
    }
    return left;
  }

  function markNodeSubmitCooldown(task, waitMs) {
    if (!task || !task.nodeId) return;
    const numeric = Number(waitMs);
    const ms = Number.isFinite(numeric) && numeric > 0 ? Math.max(500, numeric) : NODE_SUBMIT_COOLDOWN_MS;
    runtime.nodeSubmitCooldowns[String(task.nodeId)] = Date.now() + ms;
  }

  function hasRunAcceptanceSignal(nodeEl) {
    if (!nodeEl) return false;
    const nodeText = (nodeEl.innerText || "").toLowerCase();
    if (hasNodeSpinner(nodeEl, nodeText)) return true;
    const state = detectNodeRunState(null, nodeEl, { includeGlobalToast: true });
    return state === STATUS.RUNNING;
  }

  async function trySubmitTask(task) {
    if (isTopazTask(task) && !isTopazPrerequisitesReady(task)) {
      task.status = STATUS.WAIT_UPSTREAM;
      task.retryAt = 0;
      task.startedAt = 0;
      task.runAccepted = false;
      task.lastError = "";
      return false;
    }

    if (runtime.runToken && Number(task.runToken || 0) !== Number(runtime.runToken)) {
      task.runToken = runtime.runToken;
      task.attemptsThisRun = 0;
    }

    const coolLeft = getNodeSubmitCooldownLeftMs(task);
    if (coolLeft > 0) {
      setTaskQueued(task, "submit cooldown", coolLeft);
      return false;
    }

    const nodeFound = selectNode(task);
    if (!nodeFound) {
      if (!isOwnedByCurrentWindow(task)) {
        setTaskQueued(task, "waiting source window run", QUEUE_RECHECK_MS);
      } else {
        setTaskRetry(task, "node not found");
      }
      return false;
    }

    await sleep(500);
    const nodeEl = findNodeElement(task);
    const runBtn = findRunButtonForTask(task, nodeEl);
    if (!runBtn) {
      if (hasRunAcceptanceSignal(nodeEl)) {
        task.status = STATUS.RUNNING;
        task.runAccepted = true;
        ensureTaskRunStarted(task);
        if (!task.runFirstAcceptedAt) task.runFirstAcceptedAt = Date.now();
        task.downloadCountBeforeRun = runtime.downloadedInThisRun;
        task.timeoutDefers = 0;
        if (!Array.isArray(task.assetKeysBeforeRun) || !task.assetKeysBeforeRun.length) {
          task.assetKeysBeforeRun = getNodeAssetKeys(task);
        }
        if (!Array.isArray(task.globalAssetKeysBeforeRun) || !task.globalAssetKeysBeforeRun.length) {
          task.globalAssetKeysBeforeRun = getGlobalAssetKeys();
        }
        task.retryAt = 0;
        task.lastError = "";
        persistState();
        renderTaskList();
        return true;
      }
      setTaskRetry(task, "run button not found");
      return false;
    }

    if (isControlDisabled(runBtn)) {
      const disabledState = detectNodeRunState(task, nodeEl, { includeGlobalToast: true, ignoreNodeText: true });
      if (disabledState === STATUS.RUNNING || hasRunAcceptanceSignal(nodeEl)) {
        task.status = STATUS.RUNNING;
        task.runAccepted = true;
        markNodeSubmitCooldown(task, NODE_SUBMIT_COOLDOWN_MS);
        ensureTaskRunStarted(task);
        if (!task.runFirstAcceptedAt) task.runFirstAcceptedAt = Date.now();
        task.downloadCountBeforeRun = runtime.downloadedInThisRun;
        task.timeoutDefers = 0;
        if (!Array.isArray(task.assetKeysBeforeRun) || !task.assetKeysBeforeRun.length) {
          task.assetKeysBeforeRun = getNodeAssetKeys(task);
        }
        if (!Array.isArray(task.globalAssetKeysBeforeRun) || !task.globalAssetKeysBeforeRun.length) {
          task.globalAssetKeysBeforeRun = getGlobalAssetKeys();
        }
        task.retryAt = 0;
        task.lastError = "";
        persistState();
        renderTaskList();
        return true;
      }
      if (disabledState === STATUS.RETRY_WAIT) {
        setTaskQueued(task, "too many tasks running", THROTTLE_RECHECK_MS);
        return false;
      }
      const disabledReason = getNodeErrorReason(nodeEl, { includeGlobalToast: true, ignoreNodeText: true });
      if (isDefinitiveTaskError(disabledReason)) {
        if (!hasAttemptedThisRun(task)) {
          setTaskQueued(task, "waiting fresh rerun", 3000);
          return false;
        }
        setTaskError(task, disabledReason);
        return false;
      }
      setTaskQueued(task, "run button disabled", 3000);
      return false;
    }

    task.assetKeysBeforeRun = getNodeAssetKeys(task);
    task.globalAssetKeysBeforeRun = getGlobalAssetKeys();
    markNodeSubmitCooldown(task, NODE_SUBMIT_COOLDOWN_MS);
    runBtn.click();
    task.status = STATUS.RUNNING;
    ensureTaskRunStarted(task);
    if (!task.runFirstAcceptedAt) task.runFirstAcceptedAt = Date.now();
    task.downloadCountBeforeRun = runtime.downloadedInThisRun;
    task.timeoutDefers = 0;
    task.attempts = Number(task.attempts || 0) + 1;
    task.attemptsThisRun = Number(task.attemptsThisRun || 0) + 1;
    task.runAccepted = hasRunAcceptanceSignal(nodeEl);
    task.retryAt = 0;
    task.lastError = "";
    persistState();
    renderTaskList();

    await sleep(1200);
    if (!task.runAccepted) {
      task.runAccepted = hasRunAcceptanceSignal(nodeEl);
    }
    const postState = detectNodeRunState(task, nodeEl, { includeGlobalToast: true });
    if (postState === STATUS.RUNNING) {
      task.runAccepted = true;
      if (!task.runFirstAcceptedAt) task.runFirstAcceptedAt = Date.now();
      return true;
    }
    if (postState === STATUS.COMPLETED) {
      const elapsed = Date.now() - Number(task.startedAt || Date.now());
      if (!shouldConfirmCompleted(task, nodeEl, elapsed)) {
        setTaskQueued(task, "waiting completion confirmation", 3000);
        return false;
      }
      setTaskCompleted(task);
      return false;
    }
    if (postState === STATUS.RETRY_WAIT) {
      setTaskQueued(task, "too many tasks running", THROTTLE_RECHECK_MS);
      return false;
    }
    if (postState === STATUS.TEXT_TOO_LONG) {
      const reason = getNodeErrorReason(nodeEl, { includeGlobalToast: true });
      setTaskTextTooLong(task, reason);
      return false;
    }
    if (postState === STATUS.ERROR) {
      const reason = getNodeErrorReason(nodeEl, { includeGlobalToast: true });
      if (isThrottleReason(reason)) {
        setTaskQueued(task, reason, THROTTLE_RECHECK_MS);
        return false;
      }
      if (isDefinitiveTaskError(reason)) {
        if (!task.runAccepted && Number(task.attemptsThisRun || 0) <= 1) {
          setTaskQueued(task, "waiting fresh rerun", 3000);
          return false;
        }
        if (!hasAttemptedThisRun(task)) {
          setTaskQueued(task, "waiting fresh rerun", 3000);
          return false;
        }
        setTaskError(task, reason);
      } else {
        setTaskQueued(task, reason || "node state unclear", 5000);
      }
      return false;
    }
    const verifyBtn = findRunButtonForTask(task, nodeEl);
    if (verifyBtn && isControlDisabled(verifyBtn)) {
      task.runAccepted = true;
      if (!task.runFirstAcceptedAt) task.runFirstAcceptedAt = Date.now();
      return true;
    }
    return true;
  }

  function detectNodeRunState(task, nodeEl, options) {
    if (!nodeEl) return STATUS.PENDING;

    const includeGlobalToast = Boolean(options && options.includeGlobalToast);
    const ignoreNodeText = Boolean(options && options.ignoreNodeText);
    const nodeText = ignoreNodeText ? "" : (nodeEl.innerText || "").toLowerCase();
    const localCombined = nodeText;
    const toastText = includeGlobalToast ? getToastText().toLowerCase() : "";
    const signalCombined = `${nodeText} ${toastText}`;
    const runBtn = findRunButtonInsideNode(nodeEl);

    const hasSpinner = hasNodeSpinner(nodeEl, nodeText);
    if (hasSpinner) return STATUS.RUNNING;
    if (containsAny(signalCombined, THROTTLE_KEYWORDS)) return STATUS.RETRY_WAIT;
    if (containsAny(signalCombined, TEXT_PROMPT_LIMIT_KEYWORDS)) return STATUS.TEXT_TOO_LONG;

    if (runBtn && isControlDisabled(runBtn)) {
      if (containsAny(signalCombined, MODE_LIMIT_KEYWORDS) || containsAny(signalCombined, BLOCKED_KEYWORDS)) {
        return STATUS.ERROR;
      }
      return STATUS.RUNNING;
    }

    if (!ignoreNodeText && containsAny(localCombined, RUNNING_HINTS)) return STATUS.RUNNING;
    if (!ignoreNodeText && containsAny(localCombined, SUCCESS_KEYWORDS)) return STATUS.COMPLETED;
    if (containsAny(signalCombined, MODE_LIMIT_KEYWORDS) || containsAny(signalCombined, BLOCKED_KEYWORDS)) return STATUS.ERROR;
    if (!ignoreNodeText && containsAny(localCombined, ERROR_KEYWORDS)) return STATUS.ERROR;

    if (includeGlobalToast && containsAny(toastText, ERROR_KEYWORDS)) return STATUS.ERROR;

    return STATUS.PENDING;
  }

  function getNodeErrorReason(nodeEl, options) {
    if (!nodeEl) return "node error";
    const includeGlobalToast = Boolean(options && options.includeGlobalToast);
    const ignoreNodeText = Boolean(options && options.ignoreNodeText);
    const nodeText = ignoreNodeText ? "" : (nodeEl.innerText || "").toLowerCase();
    const toastText = includeGlobalToast ? getToastText().toLowerCase() : "";
    const combined = `${nodeText} ${toastText}`;

    if (containsAny(combined, THROTTLE_KEYWORDS)) return "too many tasks running";
    if (containsAny(combined, TEXT_PROMPT_LIMIT_KEYWORDS)) return "text prompt too long (max 3500)";
    if (containsAny(combined, MODE_LIMIT_KEYWORDS)) return "mode resolution mismatch";
    if (containsAny(combined, BLOCKED_KEYWORDS)) {
      return "blocked or moderation";
    }
    if (containsAny(combined, ERROR_KEYWORDS)) return "node error";
    return "node error";
  }

  function isDefinitiveTaskError(reason) {
    const text = String(reason || "").toLowerCase();
    if (!text) return false;
    if (text.includes("blocked or moderation")) return true;
    if (text.includes("mode resolution mismatch")) return true;
    if (text.includes("text prompt too long")) return true;
    return false;
  }

  function hasNodeSpinner(nodeEl, nodeText) {
    if (!nodeEl) return false;
    const spinnerSelector = [
      "[aria-busy='true']",
      "[role='progressbar']",
      "[class*='spinner']",
      "[class*='spin']",
      "[class*='animate-spin']",
      "[data-state='loading']",
      "svg[class*='spin']",
      "svg[class*='loading']"
    ].join(",");
    if (nodeEl.querySelector(spinnerSelector)) return true;

    const stopBtn = Array.from(nodeEl.querySelectorAll("button,[role='button']")).find((btn) => {
      const t = `${btn.textContent || ""} ${btn.getAttribute("aria-label") || ""}`.toLowerCase();
      return containsAny(t, STOP_LABELS);
    });
    if (stopBtn) return true;

    if (containsAny(nodeText, RUNNING_HINTS) && !containsAny(nodeText, THROTTLE_KEYWORDS)) return true;

    return false;
  }

  function getNodeAssetKeys(task) {
    if (!task || !task.nodeId) return [];
    try {
      const assets = collectAssetLinks(new Set([task.nodeId]));
      if (!Array.isArray(assets)) return [];
      return assets.map((item) => String(item && item.key ? item.key : "")).filter(Boolean);
    } catch (err) {
      return [];
    }
  }

  function hasFreshNodeOutputAsset(task) {
    if (!task) return false;
    const current = getNodeAssetKeys(task);
    if (!current.length) return false;
    const before = new Set(
      Array.isArray(task.assetKeysBeforeRun)
        ? task.assetKeysBeforeRun.map((item) => String(item || "")).filter(Boolean)
        : []
    );
    return current.some((key) => !before.has(key));
  }

  function getGlobalAssetKeys() {
    try {
      const assets = collectAssetLinks();
      if (!Array.isArray(assets)) return [];
      return assets.map((item) => String(item && item.key ? item.key : "")).filter(Boolean);
    } catch (err) {
      return [];
    }
  }

  function hasTaskCompletionEvidence(task) {
    if (!task || !task.runAccepted) return false;
    return hasFreshNodeOutputAsset(task);
  }

  function shouldConfirmCompleted(task, nodeEl, elapsedMs) {
    if (!task || !task.runAccepted) return false;
    if (nodeEl && hasRunAcceptanceSignal(nodeEl)) return false;
    if (hasTaskCompletionEvidence(task)) return true;

    // Fallback: no spinner, run button is available for a stable period after acceptance.
    const acceptedAt = Number(task.runFirstAcceptedAt || task.startedAt || 0);
    if (!acceptedAt) return false;
    const stableMs = Date.now() - acceptedAt;
    if (stableMs < Math.max(15000, state.runIntervalSec * 3000)) return false;
    const runBtn = findRunButtonForTask(task, nodeEl);
    if (runBtn && !isControlDisabled(runBtn)) return true;
    return false;
  }

  function isThrottleReason(reason) {
    const text = String(reason || "").toLowerCase();
    if (!text) return false;
    return containsAny(text, ["too many tasks", "running or pending", "rate limit", "\u4efb\u52a1\u8fc7\u591a", "\u6392\u961f"]);
  }

  function setTaskCompleted(task) {
    freezeTaskRunDuration(task);
    const repeat = getTaskRepeatInfo(task);
    const target = repeat.target;
    const nextDone = Math.min(target, repeat.done + 1);
    const isFinal = nextDone >= target;

    task.repeatTarget = target;
    task.repeatDone = nextDone;
    task.retryAt = 0;
    task.runDurationSec = Math.max(0, Math.floor(Number(task.runDurationSec || 0)));
    task.runFirstAcceptedAt = 0;
    task.downloadCountBeforeRun = 0;
    task.timeoutDefers = 0;
    task.attemptsThisRun = 0;
    task.runAccepted = false;
    task.assetKeysBeforeRun = [];
    task.globalAssetKeysBeforeRun = [];
    task.lastError = "";

    if (isFinal) {
      task.status = STATUS.COMPLETED;
      task.enabled = false;
    } else {
      task.status = STATUS.PENDING;
      task.enabled = true;
      task.startedAt = 0;
    }

    if (runtime.isRunning && task && task.nodeId) {
      runtime.completedNodeIdsForDownload.add(task.nodeId);
    }
    persistState();
    renderTaskList();
    if (isFinal) {
      log(`\u4efb\u52a1\u5df2\u5b8c\u6210\uff1a${task.name}`);
    } else {
      log(`\u4efb\u52a1\u8f6e\u6b21\u5b8c\u6210\uff1a${task.name} (${nextDone}/${target})`);
    }
    if (runtime.isRunning && state.autoDownload) {
      monitorDownloadTick("completed").catch((err) => log(`\u4e0b\u8f7d\u76d1\u63a7\u5f02\u5e38\uff1a${err.message || err}`));
    }
  }

  function setTaskError(task, reason) {
    freezeTaskRunDuration(task);
    task.repeatTarget = getTaskRepeatTarget(task);
    task.repeatDone = getTaskRepeatDone(task, task.repeatTarget);
    task.status = STATUS.ERROR;
    task.enabled = false;
    task.retryAt = 0;
    task.runFirstAcceptedAt = 0;
    task.downloadCountBeforeRun = 0;
    task.timeoutDefers = 0;
    task.runAccepted = false;
    task.assetKeysBeforeRun = [];
    task.globalAssetKeysBeforeRun = [];
    task.lastError = String(reason || "");
    persistState();
    renderTaskList();
    log(`\u4efb\u52a1\u5f02\u5e38\uff1a${task.name}\uff08${toReasonText(task.lastError)}\uff09`);
  }

  function setTaskTextTooLong(task, reason) {
    freezeTaskRunDuration(task);
    task.repeatTarget = getTaskRepeatTarget(task);
    task.repeatDone = getTaskRepeatDone(task, task.repeatTarget);
    task.status = STATUS.TEXT_TOO_LONG;
    task.enabled = false;
    task.retryAt = 0;
    task.runFirstAcceptedAt = 0;
    task.downloadCountBeforeRun = 0;
    task.timeoutDefers = 0;
    task.runAccepted = false;
    task.assetKeysBeforeRun = [];
    task.globalAssetKeysBeforeRun = [];
    task.lastError = String(reason || "text prompt too long (max 3500)");
    persistState();
    renderTaskList();
    log(`\u4efb\u52a1\u5b57\u6570\u8d85\u9650\uff1a${task.name}\uff08${toReasonText(task.lastError)}\uff09`);
  }

  function setTaskRetry(task, reason, delayMs) {
    freezeTaskRunDuration(task);
    const numericDelay = Number(delayMs);
    const waitMs = Number.isFinite(numericDelay) && numericDelay > 0 ? Math.max(1000, numericDelay) : RETRY_DELAY_MS;
    const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
    task.status = STATUS.RETRY_WAIT;
    task.retryAt = Date.now() + waitMs;
    task.downloadCountBeforeRun = 0;
    task.timeoutDefers = 0;
    task.runAccepted = false;
    task.assetKeysBeforeRun = [];
    task.globalAssetKeysBeforeRun = [];
    task.lastError = String(reason || "retry");
    persistState();
    renderTaskList();
    log(`\u4efb\u52a1\u5c06\u5728 ${waitSec} \u79d2\u540e\u91cd\u8bd5\uff1a${task.name}\uff08${toReasonText(task.lastError)}\uff09`);
  }

  function setTaskQueued(task, reason, delayMs) {
    freezeTaskRunDuration(task);
    const numericDelay = Number(delayMs);
    const waitMs = Number.isFinite(numericDelay) && numericDelay > 0 ? Math.max(1000, numericDelay) : 0;
    task.status = STATUS.WAIT_UPSTREAM;
    task.retryAt = waitMs > 0 ? Date.now() + waitMs : 0;
    task.startedAt = 0;
    task.downloadCountBeforeRun = 0;
    task.timeoutDefers = 0;
    task.runAccepted = false;
    task.assetKeysBeforeRun = [];
    task.globalAssetKeysBeforeRun = [];
    task.lastError = String(reason || "");
    persistState();
    renderTaskList();
    log(`\u4efb\u52a1\u8fdb\u5165\u5f85\u8fd0\u884c\uff1a${task.name}\uff08${toReasonText(task.lastError || "waiting")}\uff09`);
  }

  function findRunButtonForTask(task, nodeEl) {
    if (nodeEl) {
      const local = findRunButtonInsideNode(nodeEl);
      if (local) return local;
    }
    return null;
  }

  function findRunButtonInsideNode(nodeEl) {
    if (!nodeEl) return null;
    const btns = Array.from(nodeEl.querySelectorAll("button,[role='button']"));
    for (const btn of btns) {
      const txt = `${btn.textContent || ""} ${btn.getAttribute("aria-label") || ""}`.toLowerCase().trim();
      if (!txt) continue;
      if (!containsAny(txt, RUN_LABELS)) continue;
      if (containsAny(txt, STOP_LABELS)) continue;
      return btn;
    }
    return null;
  }

  function findGlobalRunButton() {
    const candidates = Array.from(document.querySelectorAll("button,[role='button']"));
    let best = null;
    let bestScore = -1;
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const text = `${el.textContent || ""} ${el.getAttribute("aria-label") || ""}`.toLowerCase().trim();
      if (!text) continue;
      if (!containsAny(text, RUN_LABELS)) continue;
      if (containsAny(text, STOP_LABELS)) continue;

      let score = 0;
      if (/^run$|^generate$|\u8fd0\u884c|\u751f\u6210/.test(text)) score += 8;
      if (!isControlDisabled(el)) score += 4;
      if (text.length <= 24) score += 2;
      const rect = el.getBoundingClientRect();
      if (rect.bottom > window.innerHeight * 0.45) score += 1;

      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  function isControlDisabled(el) {
    if (!el) return true;
    if (el.disabled) return true;
    if (el.getAttribute("aria-disabled") === "true") return true;
    return false;
  }

  function findNodeElement(task) {
    const escaped = cssEscape(task.nodeId);
    const exact = document.querySelector(`.react-flow__node[data-id="${escaped}"]`);
    if (exact) return getNodeRoot(exact);

    const loose = document.querySelector(`[data-id="${escaped}"], [data-nodeid="${escaped}"], #${escaped}`);
    if (loose) return getNodeRoot(loose);

    return null;
  }

  function selectNode(task) {
    const el = findNodeElement(task);
    if (!el) return false;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    const rect = el.getBoundingClientRect();
    const x = rect.left + Math.min(rect.width * 0.5, 40);
    const y = rect.top + Math.min(rect.height * 0.5, 20);
    const events = ["mouseenter", "mouseover", "mousemove", "mousedown", "mouseup", "click"];
    for (const type of events) {
      el.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          button: 0
        })
      );
    }
    return true;
  }

  function tryClickZoomToSelectionControl() {
    const candidates = Array.from(document.querySelectorAll("button,[role='button']"));
    for (const el of candidates) {
      if (!isVisible(el) || isControlDisabled(el)) continue;
      const text = [
        el.textContent || "",
        el.getAttribute("aria-label") || "",
        el.getAttribute("title") || "",
        el.getAttribute("data-tooltip") || "",
        el.getAttribute("data-tip") || ""
      ]
        .join(" ")
        .toLowerCase();
      if (
        containsAny(text, [
          "zoom to selection",
          "zoom selection",
          "fit selection",
          "frame selection",
          "\u7f29\u653e\u5230\u9009\u4e2d",
          "\u7f29\u653e\u5230\u9009\u62e9",
          "\u805a\u7126\u9009\u4e2d"
        ])
      ) {
        el.click();
        return true;
      }
    }
    return false;
  }

  function triggerZoomSelectionShortcut() {
    const init = {
      key: "z",
      code: "KeyZ",
      keyCode: 90,
      which: 90,
      bubbles: true,
      cancelable: true
    };
    document.dispatchEvent(new KeyboardEvent("keydown", init));
    window.dispatchEvent(new KeyboardEvent("keydown", init));
    document.dispatchEvent(new KeyboardEvent("keyup", init));
    window.dispatchEvent(new KeyboardEvent("keyup", init));
  }

  async function focusTaskNodeWithZoom(task) {
    const selected = selectNode(task);
    if (!selected) return false;
    await sleep(120);
    if (!tryClickZoomToSelectionControl()) {
      triggerZoomSelectionShortcut();
    }
    return true;
  }

  function parseTabIdFromInstanceId(instanceId) {
    const text = String(instanceId || "").trim();
    const m = text.match(/^tab-(\d+)$/i);
    if (!m) return null;
    const tabId = Number(m[1]);
    return Number.isFinite(tabId) ? tabId : null;
  }

  function requestActivateAndFocusNodeInTab(tabId, task) {
    return new Promise((resolve) => {
      if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
        resolve({ ok: false, error: "runtime unavailable" });
        return;
      }
      chrome.runtime.sendMessage(
        {
          type: "RUNWAY_QUEUE_ACTIVATE_AND_FOCUS_NODE",
          payload: {
            tabId,
            nodeId: String(task && task.nodeId ? task.nodeId : ""),
            name: String(task && task.name ? task.name : "")
          }
        },
        (response) => {
          const err = chrome.runtime && chrome.runtime.lastError;
          if (err) {
            resolve({ ok: false, error: err.message || "runtime error" });
            return;
          }
          resolve(response && typeof response === "object" ? response : { ok: false, error: "no response" });
        }
      );
    });
  }

  async function focusTaskNodeWithWindowSwitch(task) {
    if (!task) return false;
    if (isOwnedByCurrentWindow(task)) {
      return focusTaskNodeWithZoom(task);
    }
    const sourceTabId = parseTabIdFromInstanceId(task.sourceInstanceId);
    if (!Number.isFinite(sourceTabId)) {
      return focusTaskNodeWithZoom(task);
    }
    const resp = await requestActivateAndFocusNodeInTab(sourceTabId, task);
    if (resp && resp.ok) {
      log(`\u5df2\u5207\u6362\u5230\u6765\u6e90\u7a97\u53e3\u5b9a\u4f4d\u8282\u70b9\uff1a${task.name}`);
      return true;
    }
    console.warn("[RunwayQueue] cross-window focus failed", resp && resp.error ? resp.error : resp);
    return false;
  }

  function getToastText() {
    const toastEls = Array.from(document.querySelectorAll("[role='alert'],[class*='toast'],[class*='notification']"));
    return toastEls.map((el) => el.innerText || "").join(" ");
  }

  function discoverNodes(options) {
    const selectedOnly = Boolean(options && options.selectedOnly);
    const strictModelOnly = Boolean(options && options.strictModelOnly);

    const baseElements = Array.from(document.querySelectorAll(".react-flow__node"));
    const elements = baseElements.length
      ? baseElements
      : Array.from(document.querySelectorAll("[data-id].react-flow__node, [data-nodeid], .react-flow [data-id]"));
    const seen = new Set();
    const result = [];

    for (const el of elements) {
      const nodeEl = getNodeRoot(el);
      if (!nodeEl || !isVisible(nodeEl)) continue;
      if (selectedOnly && !isNodeSelected(nodeEl)) continue;
      const nodeId = getNodeId(nodeEl);
      if (!nodeId || seen.has(nodeId)) continue;

      const name = getNodeName(nodeEl);
      const text = `${name} ${(nodeEl.innerText || "").trim()}`.toLowerCase();
      if (strictModelOnly && !isModelTaskNode(nodeEl, text)) continue;

      const modelInfo = detectModelInfoFromNode(nodeEl, name);
      result.push({
        nodeId,
        name,
        modelName: modelInfo.modelName,
        modelKind: modelInfo.modelKind
      });
      seen.add(nodeId);
    }

    result.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    return result;
  }

  function isModelTaskNode(el, text) {
    if (!el) return false;
    if (findRunButtonInsideNode(el)) return true;
    const name = String(getNodeName(el) || "").toLowerCase().trim();
    if (isLikelyInputAssetNode(name, text)) return false;
    const hasModelWord = MODEL_KEYWORDS.some((k) => text.includes(k));
    const hasNonModelWord = NON_MODEL_KEYWORDS.some((k) => text.includes(k));
    return hasModelWord && !hasNonModelWord;
  }

  function isLikelyInputAssetNode(name, text) {
    if (INPUT_NODE_EXACT_NAMES.has(name)) return true;
    return INPUT_NODE_HINTS.some((k) => text.includes(k));
  }

  function isNodeSelected(el) {
    if (!el) return false;
    if (el.classList.contains("selected")) return true;
    if (el.classList.contains("react-flow__node-selected")) return true;
    if (el.getAttribute("aria-selected") === "true") return true;
    if (el.dataset && (el.dataset.selected === "true" || el.dataset.isSelected === "true")) return true;
    return false;
  }

  function getNodeRoot(el) {
    if (!el) return null;
    if (el.classList && el.classList.contains("react-flow__node")) return el;
    if (typeof el.closest === "function") {
      const root = el.closest(".react-flow__node");
      if (root) return root;
    }
    return el;
  }

  function getNodeId(el) {
    if (!el) return "";
    const cands = [
      el.getAttribute("data-id"),
      el.dataset ? el.dataset.id : "",
      el.getAttribute("data-nodeid"),
      el.dataset ? el.dataset.nodeid : "",
      el.id
    ];
    for (const v of cands) {
      if (typeof v === "string" && v.trim().length >= 6) return v.trim();
    }
    return "";
  }

  function getNodeName(el) {
    if (!el) return "\u672a\u547d\u540d\u8282\u70b9";
    const titleSelector = [
      "[data-testid*=title]",
      "[class*=title]",
      "h1,h2,h3,h4,h5,strong,b",
      ".label",
      ".name"
    ].join(",");
    const nameEl = el.querySelector(titleSelector);
    const fallback = (nameEl && nameEl.textContent) || el.innerText || "\u672a\u547d\u540d\u8282\u70b9";
    return fallback.replace(/\s+/g, " ").trim().slice(0, 80) || "\u672a\u547d\u540d\u8282\u70b9";
  }

  function normalizeModelKind(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (!raw) return "";
    if (raw.includes("video") || raw.includes("\u89c6\u9891")) return "Video";
    if (raw.includes("image") || raw.includes("\u56fe\u50cf") || raw.includes("\u56fe\u7247")) return "Image";
    return "";
  }

  function normalizeModelName(value) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, 64);
  }

  function detectModelInfoFromNode(nodeEl, fallbackName) {
    const snippets = [];
    snippets.push(String(fallbackName || ""));
    snippets.push(String(nodeEl && nodeEl.innerText ? nodeEl.innerText : ""));
    if (nodeEl && nodeEl.getAttribute) {
      snippets.push(String(nodeEl.getAttribute("aria-label") || ""));
      snippets.push(String(nodeEl.getAttribute("data-model") || ""));
      snippets.push(String(nodeEl.getAttribute("data-model-name") || ""));
      snippets.push(String(nodeEl.getAttribute("data-title") || ""));
    }
    if (nodeEl && nodeEl.querySelectorAll) {
      const richEls = Array.from(
        nodeEl.querySelectorAll(
          "[data-model],[data-model-name],[data-testid*='model'],[aria-label*='model'],[class*='model'],[class*='title']"
        )
      ).slice(0, 20);
      for (const el of richEls) {
        snippets.push(String(el.getAttribute && el.getAttribute("data-model-name") || ""));
        snippets.push(String(el.getAttribute && el.getAttribute("data-model") || ""));
        snippets.push(String(el.getAttribute && el.getAttribute("aria-label") || ""));
        snippets.push(String(el.textContent || ""));
      }
    }
    return detectModelInfoFromText(snippets.join("\n"), fallbackName);
  }

  function detectModelInfoFromText(rawText, fallbackName) {
    const text = String(rawText || "").replace(/\s+/g, " ").trim();
    const lower = text.toLowerCase();
    const fallback = normalizeModelName(fallbackName);

    const patterns = [
      { re: /seedream\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Seedream${m[1]}` },
      { re: /seedance\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Seedance${m[1]}` },
      { re: /gen[-\s]*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Gen-${m[1]}` },
      { re: /veo\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Veo${m[1]}` },
      { re: /kling\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Kling${m[1]}` },
      { re: /pixverse\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Pixverse${m[1]}` },
      { re: /vidu\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Vidu${m[1]}` },
      { re: /flux\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Flux${m[1]}` },
      { re: /sora\s*([0-9]+(?:\.[0-9]+)*)/i, fmt: (m) => `Sora${m[1]}` },
      { re: /topaz(?:\s*ai)?/i, fmt: () => "Topaz AI" }
    ];

    let modelName = "";
    for (const item of patterns) {
      const match = lower.match(item.re);
      if (match) {
        modelName = normalizeModelName(item.fmt(match));
        break;
      }
    }
    if (!modelName) {
      const fallbackInfo = String(fallback || "").toLowerCase();
      for (const item of patterns) {
        const match = fallbackInfo.match(item.re);
        if (match) {
          modelName = normalizeModelName(item.fmt(match));
          break;
        }
      }
    }
    if (!modelName) {
      const lines = String(rawText || "")
        .split(/\r?\n/)
        .map((line) => normalizeModelName(line))
        .filter(Boolean);
      for (const line of lines) {
        const l = line.toLowerCase();
        if (l.length < 3 || l.length > 40) continue;
        if (containsAny(l, ["run", "generate", "delete", "download", "edit name", "lock node"])) continue;
        if (
          containsAny(l, ["seedream", "seedance", "veo", "kling", "sora", "flux", "topaz", "pixverse", "vidu", "gen-"])
        ) {
          modelName = line.replace(/\s+/g, "");
          break;
        }
      }
    }
    if (!modelName && fallback && containsAny(fallback.toLowerCase(), MODEL_KEYWORDS)) {
      modelName = fallback;
    }
    if (!modelName) modelName = "\u672a\u8bc6\u522b\u6a21\u578b";

    const kindByModel = normalizeModelKind(modelName);
    let modelKind = kindByModel;
    if (!modelKind) {
      if (containsAny(lower, ["text/image to image", "image to image", "text to image", "image generator", "\u6587\u751f\u56fe", "\u56fe\u751f\u56fe"])) {
        modelKind = "Image";
      } else if (containsAny(lower, ["text to video", "image to video", "video generator", "\u6587\u751f\u89c6\u9891", "\u56fe\u751f\u89c6\u9891"])) {
        modelKind = "Video";
      }
    }
    if (!modelKind) {
      const m = modelName.toLowerCase();
      if (containsAny(m, ["seedream", "flux", "image"])) {
        modelKind = "Image";
      } else if (containsAny(m, ["seedance", "veo", "kling", "sora", "pixverse", "vidu", "gen-", "topaz", "video"])) {
        modelKind = "Video";
      }
    }
    return {
      modelName: normalizeModelName(modelName) || "\u672a\u8bc6\u522b\u6a21\u578b",
      modelKind: modelKind || ""
    };
  }

  function isModelActionLine(line) {
    const lower = String(line || "").toLowerCase();
    if (!lower) return false;
    return MODEL_MENU_ACTION_KEYWORDS.some((k) => lower.includes(String(k).toLowerCase()));
  }

  function parseModelInfoFromOpenMenuText(rawText) {
    const lines = String(rawText || "")
      .split(/\r?\n/)
      .map((line) => normalizeModelName(line))
      .filter(Boolean);
    if (!lines.length) return null;

    const nonActionLines = lines.filter((line) => !isModelActionLine(line));
    if (!nonActionLines.length) return null;

    let modelName = "";
    let typeLine = "";
    for (const line of nonActionLines) {
      const lower = line.toLowerCase();
      if (!typeLine && containsAny(lower, ["to image", "to video", "text/image", "image to", "video to", "\u6587\u751f", "\u56fe\u751f"])) {
        typeLine = line;
        continue;
      }
      if (!modelName) {
        modelName = line;
        break;
      }
    }
    if (!modelName && nonActionLines.length) modelName = nonActionLines[0];
    if (!typeLine && nonActionLines.length > 1) typeLine = nonActionLines[1];

    const info = detectModelInfoFromText(`${modelName}\n${typeLine}`, modelName);
    if (!info || !info.modelName || info.modelName === "\u672a\u8bc6\u522b\u6a21\u578b") return null;
    return info;
  }

  function readModelInfoFromOpenNodeMenu() {
    const selectors = [
      "[role='menu']",
      "[data-radix-menu-content]",
      "[data-radix-popper-content-wrapper]",
      "[class*='menu']",
      "[class*='dropdown']",
      "[class*='popover']"
    ].join(",");
    const candidates = Array.from(document.querySelectorAll(selectors));
    const visible = candidates.filter((el) => isVisible(el));
    if (!visible.length) return null;

    let best = null;
    let bestScore = -1;
    for (const el of visible) {
      const text = String(el.innerText || "").trim();
      if (!text) continue;
      let score = 0;
      if (containsAny(text.toLowerCase(), MODEL_MENU_ACTION_KEYWORDS)) score += 5;
      if (containsAny(text.toLowerCase(), ["edit name", "duplicate", "delete", "\u7f16\u8f91", "\u590d\u5236", "\u5220\u9664"])) score += 3;
      if (score > bestScore) {
        best = text;
        bestScore = score;
      }
    }
    if (!best) return null;
    return parseModelInfoFromOpenMenuText(best);
  }

  function applyTaskModelInfo(task, info) {
    if (!task || !info || typeof info !== "object") return false;
    const nextName = normalizeModelName(info.modelName || "");
    const nextKind = normalizeModelKind(info.modelKind || "");
    let changed = false;
    if (nextName && nextName !== normalizeModelName(task.modelName || "")) {
      task.modelName = nextName;
      changed = true;
    }
    if (nextKind && nextKind !== normalizeModelKind(task.modelKind || "")) {
      task.modelKind = nextKind;
      changed = true;
    }
    return changed;
  }

  function isTaskModelUnknown(task) {
    const name = normalizeModelName(task && task.modelName ? task.modelName : "");
    if (!name) return true;
    if (name === "\u672a\u8bc6\u522b\u6a21\u578b") return true;
    if (name === "\u6a21\u578b\u8bc6\u522b\u4e2d") return true;
    return false;
  }

  function findNodeMenuButton(nodeEl) {
    if (!nodeEl || !nodeEl.querySelectorAll) return null;
    const nodeRect = nodeEl.getBoundingClientRect();
    const candidates = Array.from(nodeEl.querySelectorAll("button,[role='button']"));
    let best = null;
    let bestScore = -1;

    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const label = [
        el.textContent || "",
        el.getAttribute("aria-label") || "",
        el.getAttribute("title") || "",
        el.getAttribute("data-testid") || "",
        el.getAttribute("class") || ""
      ]
        .join(" ")
        .toLowerCase();
      const rect = el.getBoundingClientRect();
      let score = 0;
      if (containsAny(label, ["more", "menu", "actions", "options", "ellipsis", "\u66f4\u591a", "\u83dc\u5355", "\u64cd\u4f5c"])) score += 5;
      if (el.querySelector && el.querySelector("svg")) score += 1;
      if (rect.width <= 40 && rect.height <= 40) score += 1;
      if (rect.right >= nodeRect.left + nodeRect.width * 0.66) score += 2;
      if (rect.top <= nodeRect.top + nodeRect.height * 0.4) score += 2;
      if (containsAny(label, ["run", "generate", "stop", "\u8fd0\u884c", "\u751f\u6210", "\u505c\u6b62"])) score -= 3;

      if (score > bestScore) {
        best = el;
        bestScore = score;
      }
    }
    return bestScore >= 3 ? best : null;
  }

  function closeAnyOpenMenu() {
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true
      })
    );
  }

  async function probeModelInfoByNodeMenu(task, nodeEl) {
    if (!task || !nodeEl) return null;
    const menuBtn = findNodeMenuButton(nodeEl);
    if (!menuBtn) return null;
    if (isControlDisabled(menuBtn)) return null;

    const menuInfoBefore = readModelInfoFromOpenNodeMenu();
    if (menuInfoBefore) return menuInfoBefore;

    menuBtn.click();
    await sleep(120);
    const menuInfo = readModelInfoFromOpenNodeMenu();
    closeAnyOpenMenu();
    await sleep(50);
    return menuInfo || null;
  }

  function scheduleModelInfoResolve(immediate) {
    if (runtime.modelResolveTimer) {
      clearTimeout(runtime.modelResolveTimer);
      runtime.modelResolveTimer = null;
    }
    const runNow = immediate === true;
    if (runNow) {
      resolveMissingTaskModelsNow().catch((err) => {
        console.warn("[RunwayQueue] resolve model info failed", err);
      });
      return;
    }
    runtime.modelResolveTimer = setTimeout(() => {
      runtime.modelResolveTimer = null;
      resolveMissingTaskModelsNow().catch((err) => {
        console.warn("[RunwayQueue] resolve model info failed", err);
      });
    }, 700);
  }

  async function resolveMissingTaskModelsNow() {
    if (runtime.modelResolveBusy) {
      runtime.modelResolveQueued = true;
      return;
    }
    if (runtime.isRunning) return;

    const candidates = state.tasks.filter((task) => task && isOwnedByCurrentWindow(task) && isTaskModelUnknown(task));
    if (!candidates.length) return;

    runtime.modelResolveBusy = true;
    let changed = false;
    try {
      // Resolve a few per round to avoid UI jitter.
      const round = candidates.slice(0, 3);
      for (const task of round) {
        if (!task) continue;
        const nodeEl = findNodeElement(task);
        if (!nodeEl) continue;

        const liveInfo = detectModelInfoFromNode(nodeEl, task.name || "");
        if (applyTaskModelInfo(task, liveInfo)) {
          changed = true;
        }
        if (!isTaskModelUnknown(task)) continue;

        if (ENABLE_AUTO_MODEL_MENU_PROBE) {
          const menuInfo = await probeModelInfoByNodeMenu(task, nodeEl);
          if (menuInfo && applyTaskModelInfo(task, menuInfo)) {
            changed = true;
          }
        }
      }

      if (changed) {
        persistState();
        renderTaskList();
      }
    } finally {
      runtime.modelResolveBusy = false;
      if (runtime.modelResolveQueued) {
        runtime.modelResolveQueued = false;
        scheduleModelInfoResolve(true);
      }
    }
  }

  function getTaskModelDisplayLabel(task) {
    const taskName = normalizeModelName(task && task.name ? task.name : "");
    let modelName = normalizeModelName(task && task.modelName ? task.modelName : "");
    let modelKind = normalizeModelKind(task && task.modelKind ? task.modelKind : "");

    if ((!modelName || !modelKind) && task && isOwnedByCurrentWindow(task)) {
      const nodeEl = findNodeElement(task);
      if (nodeEl) {
        const liveInfo = detectModelInfoFromNode(nodeEl, taskName);
        if (!modelName || modelName === "\u672a\u8bc6\u522b\u6a21\u578b") modelName = liveInfo.modelName;
        if (!modelKind) modelKind = liveInfo.modelKind;
      }
    }

    if (!modelName || !modelKind) {
      const inferred = detectModelInfoFromText(`${taskName}\n${String(task && task.pageLabel ? task.pageLabel : "")}`, taskName);
      if (!modelName) modelName = inferred.modelName;
      if (!modelKind) modelKind = inferred.modelKind;
    }
    if (!modelName) modelName = taskName || "\u672a\u8bc6\u522b\u6a21\u578b";
    if (!modelKind) {
      if (modelName === "\u672a\u8bc6\u522b\u6a21\u578b") return "\u6a21\u578b\uff1a\u8bc6\u522b\u4e2d";
      return `\u6a21\u578b\uff1a${modelName}`;
    }
    return `${modelKind}\uff1a${modelName}`;
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 5 || rect.height < 5) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  function cssEscape(v) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(v);
    return String(v).replace(/["\\]/g, "\\$&");
  }

  function startDownloadMonitor() {
    stopDownloadMonitor();
    if (!state.autoDownload) return;
    runtime.monitorTimer = setInterval(() => {
      monitorDownloadTick("timer").catch((err) => log(`\u4e0b\u8f7d\u76d1\u63a7\u5f02\u5e38\uff1a${err.message || err}`));
    }, 3500);
  }

  function stopDownloadMonitor() {
    if (!runtime.monitorTimer) return;
    clearInterval(runtime.monitorTimer);
    runtime.monitorTimer = null;
  }

  async function monitorDownloadTick(reason) {
    if (!state.autoDownload || runtime.monitorBusy) return;
    runtime.monitorBusy = true;
    try {
      const completedNodeIds = runtime.completedNodeIdsForDownload;
      const hasScopedNodes = completedNodeIds instanceof Set && completedNodeIds.size > 0;
      const scopedAssets = hasScopedNodes ? collectAssetLinks(completedNodeIds) : [];
      const usedGlobalScan = scopedAssets.length === 0;
      const assets = usedGlobalScan ? collectAssetLinks() : scopedAssets;
      const preRunKeys = runtime.preRunAssetKeys instanceof Set ? runtime.preRunAssetKeys : new Set();
      const fresh = assets.filter((a) => !state.downloadedKeys[a.key] && !preRunKeys.has(a.key));
      if (!fresh.length) return;

      let reasonLabel =
        reason === "timer" ? "\u8f6e\u8be2" : reason === "final" ? "\u6536\u5c3e\u626b\u63cf" : String(reason || "");
      if (usedGlobalScan) reasonLabel += "\uff0c\u5168\u5c40\u626b\u63cf";
      log(`\u68c0\u6d4b\u5230 ${fresh.length} \u4e2a\u65b0\u7d20\u6750\uff08${reasonLabel}\uff09\u3002`);
      for (let i = 0; i < fresh.length; i += 1) {
        if (runtime.stopRequested && reason !== "final") break;
        const asset = fresh[i];
        const baseName = buildDownloadName(asset);
        let result;
        if (runtime.pickedDirHandle) {
          result = await downloadToPickedDirectory(asset.url, baseName);
          if (!result.ok) {
            log(`\u5199\u5165\u672c\u5730\u5931\u8d25\uff0c\u6539\u4e3a\u6d4f\u89c8\u5668\u4e0b\u8f7d\uff1a${result.error || "\u672a\u77e5\u9519\u8bef"}`);
            result = await requestDownload(asset.url, baseName);
          }
        } else {
          result = await requestDownload(asset.url, baseName);
        }

        if (result.ok) {
          state.downloadedKeys[asset.key] = Date.now();
          runtime.downloadedInThisRun += 1;
          log(`\u5df2\u4e0b\u8f7d\uff1a${result.filename || baseName}`);
        } else {
          log(`\u4e0b\u8f7d\u5931\u8d25\uff1a${result.error || "\u672a\u77e5\u9519\u8bef"}`);
        }
      }
      persistState();
    } finally {
      runtime.monitorBusy = false;
    }
  }

  function collectAssetLinks(targetNodeIds) {
    const map = new Map();
    const selectors = ["a[href]", "img[src]", "video[src]", "source[src]"];
    const addAssetsFromRoot = (root, fixedNodeId) => {
      if (!root || !root.querySelectorAll) return;
      const elements = root.querySelectorAll(selectors.join(","));
      for (const el of elements) {
        const raw = el.getAttribute("href") || el.getAttribute("src");
        if (!raw || typeof raw !== "string") continue;
        const url = raw.trim();
        if (!/^https?:\/\//i.test(url)) continue;
        if (!isLikelyAssetUrl(url)) continue;
        const key = normalizeAssetKey(url);
        const nodeRoot = fixedNodeId
          ? null
          : typeof el.closest === "function"
            ? el.closest(".react-flow__node")
            : null;
        const nodeId = fixedNodeId || getNodeId(nodeRoot) || "";
        if (!map.has(key)) map.set(key, { url, nodeId });
      }
    };

    const scopedNodeIds = targetNodeIds instanceof Set && targetNodeIds.size ? targetNodeIds : null;
    if (scopedNodeIds) {
      for (const nodeId of scopedNodeIds) {
        if (!nodeId) continue;
        const nodeEl = findNodeElement({ nodeId, name: "" });
        if (!nodeEl) continue;
        addAssetsFromRoot(nodeEl, String(nodeId));
      }
    } else {
      addAssetsFromRoot(document, "");
    }

    return Array.from(map.entries()).map(([key, info]) => ({
      key,
      url: info && info.url ? info.url : "",
      nodeId: info && info.nodeId ? String(info.nodeId) : ""
    }));
  }

  function isLikelyAssetUrl(url) {
    const v = url.toLowerCase();
    if (/\.(png|jpe?g|webp|gif|bmp|svg|mp4|mov|webm|mp3|wav|m4a)(\?|$)/i.test(v)) return true;
    if (v.includes("runwayusercontent") || v.includes("cloudfront.net") || v.includes("s3.amazonaws.com")) return true;
    return false;
  }

  function normalizeAssetKey(url) {
    try {
      const p = new URL(url);
      return `${p.origin}${p.pathname}`;
    } catch (err) {
      return url;
    }
  }

  function buildDownloadName(asset) {
    const source = asset && typeof asset === "object" ? asset : { nodeId: "", url: "" };
    const task = source.nodeId
      ? state.tasks.find((item) => item && item.nodeId === source.nodeId && isOwnedByCurrentWindow(item))
      : null;
    const pageLabel = task && task.pageLabel ? task.pageLabel : getCurrentPageLabel();
    let nodeNameForSeq = task && task.name ? task.name : "";
    if (source.nodeId) {
      const nodeEl = findNodeElement({ nodeId: source.nodeId, name: nodeNameForSeq });
      if (nodeEl) nodeNameForSeq = getNodeName(nodeEl);
    }
    const taskBase = buildWorkflowTaskNameFromNodeName(nodeNameForSeq, pageLabel);
    const normalizedBase = sanitizeName(taskBase || "asset");
    if (!runtime.downloadNameCounters || typeof runtime.downloadNameCounters !== "object") {
      runtime.downloadNameCounters = {};
    }
    const hit = Number(runtime.downloadNameCounters[normalizedBase] || 0);
    runtime.downloadNameCounters[normalizedBase] = hit + 1;
    if (hit <= 0) return normalizedBase;
    return `${normalizedBase}_${String(hit).padStart(2, "0")}`;
  }

  async function chooseOutputDirectory() {
    if (!state.autoDownload) {
      log("\u8bf7\u5148\u5f00\u542f\u201c\u81ea\u52a8\u4e0b\u8f7d\u201d\u3002");
      return;
    }
    if (typeof window.showDirectoryPicker !== "function") {
      log("\u5f53\u524d\u6d4f\u89c8\u5668\u4e0d\u652f\u6301\u76ee\u5f55\u9009\u62e9\u63a5\u53e3\u3002");
      return;
    }

    try {
      const draftPath = refs && refs.outputFolder ? String(refs.outputFolder.value || "").trim() : "";
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      runtime.pickedDirHandle = handle;
      runtime.pickedDirName = handle.name || "\u672a\u547d\u540d\u76ee\u5f55";
      state.downloadSubfolder = "";
      if (!String(state.outputPathDisplay || "").trim() && isLikelyAbsolutePath(draftPath)) {
        state.outputPathDisplay = draftPath;
      }
      if (isLikelyAbsolutePath(state.outputPathDisplay || "")) {
        state.lastAbsoluteOutputPath = String(state.outputPathDisplay || "").trim();
      } else if (isLikelyAbsolutePath(state.lastAbsoluteOutputPath || "")) {
        state.outputPathDisplay = String(state.lastAbsoluteOutputPath || "").trim();
      }
      persistState();
      refreshOutputPathField();
      refreshDirTip();
      log(`\u5df2\u9009\u62e9\u8f93\u51fa\u76ee\u5f55\uff1a${runtime.pickedDirName}`);
    } catch (err) {
      if (err && err.name === "AbortError") {
        log("\u5df2\u53d6\u6d88\u9009\u62e9\u76ee\u5f55\u3002");
      } else {
        log(`\u9009\u62e9\u76ee\u5f55\u5931\u8d25\uff1a${err.message || err}`);
      }
    }
  }

  async function downloadToPickedDirectory(url, baseName) {
    try {
      const resp = await fetch(url, { credentials: "omit" });
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };

      const blob = await resp.blob();
      const ext = guessExt(url, resp.headers.get("content-type"));
      const targetDir = await ensureSubfolder(runtime.pickedDirHandle, "");
      const rawName = sanitizeName(baseName) + ext;
      const fileName = await pickUniqueFileName(targetDir, rawName);
      const fh = await targetDir.getFileHandle(fileName, { create: true });
      const writer = await fh.createWritable();
      await writer.write(blob);
      await writer.close();
      return { ok: true, filename: `${runtime.pickedDirName}/${fileName}` };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  }

  async function ensureSubfolder(rootHandle, subfolder) {
    let dir = rootHandle;
    const segments = sanitizeFolderInput(subfolder)
      .split(/[\\/]/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const seg of segments) {
      dir = await dir.getDirectoryHandle(seg, { create: true });
    }
    return dir;
  }

  async function pickUniqueFileName(dirHandle, fileName) {
    const extMatch = fileName.match(/(\.[a-zA-Z0-9]{2,5})$/);
    const ext = extMatch ? extMatch[1] : "";
    const stem = ext ? fileName.slice(0, -ext.length) : fileName;
    let current = fileName;
    let idx = 1;
    while (idx < 1000) {
      try {
        await dirHandle.getFileHandle(current, { create: false });
        current = `${stem}_${String(idx).padStart(2, "0")}${ext}`;
        idx += 1;
      } catch (err) {
        if (err && err.name === "NotFoundError") return current;
        throw err;
      }
    }
    return `${stem}_${Date.now()}${ext}`;
  }

  function guessExt(url, contentType) {
    const m = url.match(/\.[a-zA-Z0-9]{2,5}(?:\?|$)/);
    if (m) return m[0].replace(/\?$/, "").toLowerCase();
    const c = (contentType || "").toLowerCase().split(";")[0].trim();
    const map = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
      "image/gif": ".gif",
      "video/mp4": ".mp4",
      "video/webm": ".webm",
      "audio/mpeg": ".mp3",
      "audio/wav": ".wav",
      "audio/x-wav": ".wav"
    };
    return map[c] || ".bin";
  }

  function requestDownload(url, baseName) {
    return new Promise((resolve) => {
      if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
        resolve({ ok: false, error: "chrome runtime unavailable" });
        return;
      }
      chrome.runtime.sendMessage(
        {
          type: "RUNWAY_QUEUE_DOWNLOAD",
          payload: {
            url,
            subfolder: "",
            baseName: sanitizeName(baseName)
          }
        },
        (response) => {
          const err = chrome.runtime.lastError;
          if (err) {
            resolve({ ok: false, error: err.message || "runtime error" });
            return;
          }
          resolve(response || { ok: false, error: "no response" });
        }
      );
    });
  }

  function sanitizeFolderInput(input) {
    const cleaned = String(input || "")
      .replace(/^[\\/]+/, "")
      .replace(/\.\./g, "")
      .replace(/[<>:"|?*]/g, "_")
      .trim();
    return cleaned;
  }

  function sanitizeName(value) {
    return String(value || "")
      .replace(/[^\p{L}\p{N}._-]/gu, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 120) || "asset";
  }

  function normalizeNodeRenameMap(raw) {
    const result = {};
    if (!raw || typeof raw !== "object") return result;
    for (const [k, v] of Object.entries(raw)) {
      const key = String(k || "").trim();
      const value = String(v || "").trim();
      if (!key || !value) continue;
      result[key] = value.slice(0, 120);
    }
    return result;
  }

  function toPositiveNumber(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return n;
  }

  function clampInt(v, fallback, min, max) {
    const n = Math.floor(Number(v));
    if (!Number.isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function getTaskRepeatTarget(task) {
    return clampInt(task && task.repeatTarget, 1, 1, MAX_REPEAT_COUNT);
  }

  function getTaskRepeatDone(task, targetOverride) {
    const targetRaw = Number(targetOverride);
    const target =
      Number.isFinite(targetRaw) && targetRaw > 0
        ? Math.floor(targetRaw)
        : getTaskRepeatTarget(task);
    const raw = Math.floor(Number(task && task.repeatDone));
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.min(target, raw);
  }

  function getTaskRepeatInfo(task) {
    const target = getTaskRepeatTarget(task);
    let done = getTaskRepeatDone(task, target);
    const status = String(task && task.status ? task.status : "");
    if (status === STATUS.COMPLETED && done < target) {
      done = target;
    }
    const currentRound = status === STATUS.COMPLETED ? done : Math.min(target, done + 1);
    return {
      target,
      done,
      currentRound,
      show: target > 1
    };
  }

  function prepareTaskForFreshRun(task, resetRepeatProgress) {
    if (!task) return;
    task.repeatTarget = getTaskRepeatTarget(task);
    task.repeatDone = resetRepeatProgress ? 0 : getTaskRepeatDone(task, task.repeatTarget);
    task.status = STATUS.PENDING;
    task.retryAt = 0;
    task.startedAt = 0;
    task.runFirstAcceptedAt = 0;
    task.downloadCountBeforeRun = 0;
    task.timeoutDefers = 0;
    task.attempts = 0;
    task.attemptsThisRun = 0;
    task.runToken = 0;
    task.runAccepted = false;
    task.assetKeysBeforeRun = [];
    task.globalAssetKeysBeforeRun = [];
    task.lastError = "";
    if (resetRepeatProgress) {
      task.runDurationSec = 0;
    } else {
      task.runDurationSec = Math.max(0, Math.floor(Number(task.runDurationSec || 0)));
    }
  }

  function normalizeTask(task) {
    if (!task || typeof task !== "object") return null;
    const taskId = typeof task.taskId === "string" && task.taskId.trim() ? task.taskId.trim() : "";
    const nodeId = typeof task.nodeId === "string" ? task.nodeId.trim() : "";
    if (!nodeId) return null;
    const name =
      typeof task.name === "string" && task.name.trim() ? task.name.trim() : `\u8282\u70b9_${nodeId.slice(0, 8)}`;
    const groupId = typeof task.groupId === "string" && task.groupId.trim() ? task.groupId.trim() : "";
    const rawLabel = String(task.sourceWindowLabel || "").trim();
    let sourceInstanceId = String(task.sourceInstanceId || "").trim();
    if (!sourceInstanceId && (!rawLabel || rawLabel.startsWith("\u672c\u7a97\u53e3("))) {
      sourceInstanceId = runtime.instanceId;
    }
    const sourceWindowLabel = resolveSourceLabel(sourceInstanceId, rawLabel);
    const createdAt = Number(task.createdAt || 0);
    const pageLabel =
      typeof task.pageLabel === "string" && task.pageLabel.trim() ? task.pageLabel.trim().slice(0, 120) : "";
    const inferredModel = detectModelInfoFromText(`${name}\n${pageLabel}`, name);
    const modelName = normalizeModelName(task.modelName || inferredModel.modelName || "");
    const modelKind = normalizeModelKind(task.modelKind || inferredModel.modelKind || "");
    let status =
      [STATUS.PENDING, STATUS.RUNNING, STATUS.COMPLETED, STATUS.ERROR, STATUS.RETRY_WAIT].includes(task.status)
      || task.status === STATUS.WAIT_UPSTREAM
        ? task.status
        : STATUS.PENDING;
    const repeatTarget = clampInt(task.repeatTarget, 1, 1, MAX_REPEAT_COUNT);
    const rawRepeatDone = Number(task.repeatDone);
    let repeatDone = Number.isFinite(rawRepeatDone) && rawRepeatDone >= 0
      ? Math.floor(rawRepeatDone)
      : status === STATUS.COMPLETED
        ? repeatTarget
        : 0;
    repeatDone = Math.min(repeatTarget, Math.max(0, repeatDone));
    if (status === STATUS.COMPLETED && repeatDone < repeatTarget) {
      status = STATUS.PENDING;
    }
    return {
      taskId,
      nodeId,
      name,
      groupId,
      sourceInstanceId,
      sourceWindowLabel,
      createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.floor(createdAt) : 0,
      pageLabel,
      modelName,
      modelKind,
      enabled: task.enabled !== false,
      status,
      retryAt: Number(task.retryAt || 0),
      startedAt: Number(task.startedAt || 0),
      runFirstAcceptedAt: Number(task.runFirstAcceptedAt || 0),
      runDurationSec: Number(task.runDurationSec || 0),
      repeatTarget,
      repeatDone,
      downloadCountBeforeRun: Number(task.downloadCountBeforeRun || 0),
      timeoutDefers: Number(task.timeoutDefers || 0),
      attempts: Number(task.attempts || 0),
      attemptsThisRun: Number(task.attemptsThisRun || 0),
      runToken: Number(task.runToken || 0),
      runAccepted: Boolean(task.runAccepted),
      assetKeysBeforeRun: Array.isArray(task.assetKeysBeforeRun)
        ? task.assetKeysBeforeRun.map((item) => String(item || "")).filter(Boolean)
        : [],
      globalAssetKeysBeforeRun: Array.isArray(task.globalAssetKeysBeforeRun)
        ? task.globalAssetKeysBeforeRun.map((item) => String(item || "")).filter(Boolean)
        : [],
      lastError: typeof task.lastError === "string" ? task.lastError : ""
    };
  }

  function ensureTaskIds() {
    if (!Array.isArray(state.tasks)) return;
    const seenLocal = new Set();
    for (const task of state.tasks) {
      if (!task || typeof task !== "object") continue;
      const isRemote = !isOwnedByCurrentWindow(task);
      let tid = String(task.taskId || "").trim();
      if (isRemote) {
        const stable = createStableRemoteTaskId(task);
        if (stable) {
          task.taskId = stable;
          continue;
        }
      }
      if (!tid || seenLocal.has(tid)) {
        tid = createUniqueTaskId();
        task.taskId = tid;
      }
      seenLocal.add(tid);
    }
  }

  function getTaskPriorityScore(task) {
    const status = String(task && task.status ? task.status : "");
    if (status === STATUS.COMPLETED) return 7000;
    if (status === STATUS.ERROR) return 6500;
    if (status === STATUS.TEXT_TOO_LONG) return 6400;
    if (status === STATUS.RUNNING) return 6000;
    if (status === STATUS.RETRY_WAIT) return 4000;
    if (status === STATUS.WAIT_UPSTREAM) return 3000;
    if (status === STATUS.PENDING) return 2000;
    return 0;
  }

  function isBetterRemoteTaskCandidate(nextTask, prevTask) {
    const nextScore = getTaskPriorityScore(nextTask);
    const prevScore = getTaskPriorityScore(prevTask);
    if (nextScore !== prevScore) return nextScore > prevScore;

    const nextRepeatTarget = getTaskRepeatTarget(nextTask);
    const prevRepeatTarget = getTaskRepeatTarget(prevTask);
    const nextRepeatDone = getTaskRepeatDone(nextTask, nextRepeatTarget);
    const prevRepeatDone = getTaskRepeatDone(prevTask, prevRepeatTarget);
    if (nextRepeatDone !== prevRepeatDone) return nextRepeatDone > prevRepeatDone;
    if (nextRepeatTarget !== prevRepeatTarget) return nextRepeatTarget > prevRepeatTarget;

    const nextStartedAt = Number(nextTask && nextTask.startedAt ? nextTask.startedAt : 0);
    const prevStartedAt = Number(prevTask && prevTask.startedAt ? prevTask.startedAt : 0);
    if (nextStartedAt !== prevStartedAt) return nextStartedAt > prevStartedAt;

    const nextDuration = Math.max(0, Math.floor(Number(nextTask && nextTask.runDurationSec ? nextTask.runDurationSec : 0)));
    const prevDuration = Math.max(0, Math.floor(Number(prevTask && prevTask.runDurationSec ? prevTask.runDurationSec : 0)));
    if (nextDuration !== prevDuration) return nextDuration > prevDuration;

    const nextRetry = Number(nextTask && nextTask.retryAt ? nextTask.retryAt : 0);
    const prevRetry = Number(prevTask && prevTask.retryAt ? prevTask.retryAt : 0);
    if (nextRetry !== prevRetry) return nextRetry > prevRetry;

    return false;
  }

  function dedupeRemoteTasks() {
    if (!Array.isArray(state.tasks) || !state.tasks.length) return 0;

    const nextTasks = [];
    const remoteKeyToIndex = new Map();
    let removed = 0;

    for (const task of state.tasks) {
      if (!task || typeof task !== "object") continue;
      if (isOwnedByCurrentWindow(task)) {
        nextTasks.push(task);
        continue;
      }

      const remoteKey = getTaskLegacyIdentityKey(task) || getTaskIdentityKey(task);
      if (!remoteKey) {
        nextTasks.push(task);
        continue;
      }

      if (!remoteKeyToIndex.has(remoteKey)) {
        remoteKeyToIndex.set(remoteKey, nextTasks.length);
        nextTasks.push(task);
        continue;
      }

      const idx = remoteKeyToIndex.get(remoteKey);
      const existing = nextTasks[idx];
      if (isBetterRemoteTaskCandidate(task, existing)) {
        nextTasks[idx] = task;
      }
      removed += 1;
    }

    if (removed > 0) {
      state.tasks = nextTasks;
    }
    return removed;
  }

  function containsAny(text, list) {
    if (!text) return false;
    const t = String(text).toLowerCase();
    return list.some((k) => t.includes(String(k).toLowerCase()));
  }

  function toReasonText(reason) {
    const raw = String(reason || "").trim();
    if (!raw) return "\u672a\u77e5\u539f\u56e0";
    const text = raw.toLowerCase();
    if (
      text.includes("mode resolution mismatch") ||
      containsAny(text, ["not available in explore mode", "switch to credits mode", "choose 720p", "1080p"])
    ) {
      return "Explore \u6a21\u5f0f\u4e0b 1080p \u4e0d\u53ef\u7528\uff0c\u8bf7\u5207\u6362 Credits Mode \u6216\u6539\u4e3a 720p";
    }
    if (containsAny(text, ["too many tasks", "running or pending", "rate limit"])) {
      return "\u540c\u8d26\u53f7\u8fd0\u884c\u4efb\u52a1\u8fc7\u591a";
    }
    if (containsAny(text, ["blocked", "moderation", "safety", "not approved", "rejected"])) {
      return "\u88ab\u62e6\u622a\u6216\u672a\u901a\u8fc7\u5ba1\u6838";
    }
    if (text.includes("text prompt too long")) {
      return `textPrompt \u8fc7\u957f\uff08\u6700\u591a ${TEXT_PROMPT_LIMIT_HARD} \u5b57\u7b26\uff09`;
    }
    if (text.includes("timeout")) return "\u4efb\u52a1\u8d85\u65f6";
    if (text.includes("node not found")) return "\u672a\u627e\u5230\u8282\u70b9";
    if (text.includes("node error")) return "\u8282\u70b9\u5f02\u5e38";
    if (text.includes("run button not found")) return "\u672a\u627e\u5230\u8fd0\u884c\u6309\u94ae";
    if (text.includes("run button disabled")) return "\u8fd0\u884c\u6309\u94ae\u4e0d\u53ef\u7528";
    if (text.includes("submit cooldown")) return "\u8282\u70b9\u63d0\u4ea4\u51b7\u5374\u4e2d";
    if (text.includes("source window")) return "\u5f53\u524d\u9875\u9762\u4e0d\u5305\u542b\u8be5\u8282\u70b9\uff0c\u7b49\u5f85\u6765\u6e90\u7a97\u53e3\u8fd0\u884c";
    if (text.includes("waiting fresh rerun")) return "\u5ffd\u7565\u65e7\u72b6\u6001\uff0c\u51c6\u5907\u91cd\u8dd1";
    if (text.includes("waiting completion confirmation")) return "\u7b49\u5f85\u5b8c\u6210\u4fe1\u53f7\u786e\u8ba4";
    if (text.includes("waiting run confirmation")) return "\u7b49\u5f85\u8fd0\u884c\u72b6\u6001\u786e\u8ba4";
    if (text.includes("retry")) return "\u7b49\u5f85\u91cd\u8bd5";
    return raw;
  }

  function bindTextPromptLimitGuard() {
    const selector = "textarea,input[type='text'],[contenteditable='true']";
    const attachListener = (el) => {
      if (!el || !el.addEventListener || el.dataset.rqTextLimitBound === "1") return;
      el.dataset.rqTextLimitBound = "1";
      const onInput = () => handleTextPromptLimitInput(el);
      el.addEventListener("input", onInput, true);
      el.addEventListener("change", onInput, true);
      onInput();
    };

    const scan = () => {
      document.querySelectorAll(selector).forEach(attachListener);
    };

    scan();
    if (runtime.textPromptObserver) {
      try {
        runtime.textPromptObserver.disconnect();
      } catch (err) {}
    }
    runtime.textPromptObserver = new MutationObserver(() => scan());
    runtime.textPromptObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function handleTextPromptLimitInput(el) {
    if (!el) return;
    const nodeEl = typeof el.closest === "function" ? el.closest(".react-flow__node") : null;
    if (!nodeEl) return;
    const value = getEditableTextValue(el);
    const len = value.length;
    if (len > TEXT_PROMPT_LIMIT_WARN) {
      markTextPromptOverLimit(el, nodeEl, len);
    } else {
      clearTextPromptOverLimitMark(el);
    }
  }

  function getEditableTextValue(el) {
    if (!el) return "";
    if (typeof el.value === "string") return el.value;
    if (el.isContentEditable) return String(el.innerText || el.textContent || "");
    return "";
  }

  function markTextPromptOverLimit(el, nodeEl, length) {
    const over = Math.max(0, Number(length) - TEXT_PROMPT_LIMIT_WARN);
    el.classList.add("rq-text-overlimit");
    el.setAttribute(
      "title",
      `当前 ${length} 字符，已超过 ${TEXT_PROMPT_LIMIT_WARN} 字符提醒阈值（模型通常限制 ${TEXT_PROMPT_LIMIT_HARD}）`
    );
    ensureTextPromptLimitBadge(nodeEl, true, length);

    const nodeId = getNodeId(nodeEl);
    const warnKey = `${nodeId || "node"}:${Math.floor(length / 20)}`;
    if (runtime.textPromptWarnedKeys.has(warnKey)) return;
    runtime.textPromptWarnedKeys.add(warnKey);
    log(
      `提示词长度提醒：节点 ${nodeId || "unknown"} 当前 ${length} 字符，超出 ${TEXT_PROMPT_LIMIT_WARN} 阈值 ${over} 字符；建议控制在 ${TEXT_PROMPT_LIMIT_HARD} 字符内。`
    );
  }

  function clearTextPromptOverLimitMark(el) {
    if (!el || !el.style) return;
    el.classList.remove("rq-text-overlimit");
    const title = String(el.getAttribute("title") || "");
    if (title.includes("提醒阈值") || title.includes("模型通常限制")) {
      el.removeAttribute("title");
    }
    const nodeEl = typeof el.closest === "function" ? el.closest(".react-flow__node") : null;
    ensureTextPromptLimitBadge(nodeEl, false, 0);
  }

  function ensureTextPromptLimitBadge(nodeEl, show, length) {
    if (!nodeEl) return;
    let badge = nodeEl.querySelector(".rq-text-limit-badge");
    if (!show) {
      if (badge && badge.parentNode) badge.parentNode.removeChild(badge);
      return;
    }
    if (badge) {
      badge.textContent = `超限${length}（需<=${TEXT_PROMPT_LIMIT_HARD}）`;
      return;
    }
    const computed = window.getComputedStyle(nodeEl);
    if (computed && computed.position === "static") {
      nodeEl.style.position = "relative";
    }
    badge = document.createElement("div");
    badge.className = "rq-text-limit-badge";
    badge.textContent = `超限${length}（需<=${TEXT_PROMPT_LIMIT_HARD}）`;
    nodeEl.appendChild(badge);
  }

  function log(msg) {
    const t = new Date().toLocaleTimeString();
    runtime.logLines.push(`[${t}] ${msg}`);
    if (runtime.logLines.length > 260) runtime.logLines.shift();
    refs.log.textContent = runtime.logLines.join("\n");
    refs.log.scrollTop = refs.log.scrollHeight;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function makeDraggable(panel, handle) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    handle.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      dragging = true;
      const rect = panel.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
      startX = ev.clientX;
      startY = ev.clientY;
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.bottom = "auto";
      panel.style.right = "auto";
      ev.preventDefault();
    });

    window.addEventListener("mousemove", (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      panel.style.left = `${Math.max(0, startLeft + dx)}px`;
      panel.style.top = `${Math.max(0, startTop + dy)}px`;
      panel.style.bottom = "auto";
    });

    window.addEventListener("mouseup", () => {
      dragging = false;
    });
  }
})();
