/** What Claude Code offers, explained in plain words. */
import type { T } from "../../shared/locale.ts";

export const rules = (t: T): Record<string, string> => ({
  allow: t("Autorisé sans demander.", "Allowed without asking."),
  ask: t("Demande toujours une confirmation.", "Always asks for confirmation."),
  deny: t("Toujours interdit.", "Always forbidden."),
  additionalDirectories: t("Dossiers accessibles en plus du projet.", "Folders available on top of the project."),
});

export const hooks = (t: T): Record<string, string> => ({
  SessionStart: t("Au début ou à la reprise d'une session.", "When a session starts or resumes."),
  UserPromptSubmit: t("Quand tu envoies un message, avant que Claude le traite.", "When you send a message, before Claude handles it."),
  PreToolUse: t("Avant un outil ; peut le bloquer.", "Before a tool; can block it."),
  PostToolUse: t("Après un outil réussi.", "After a successful tool."),
  PostToolUseFailure: t("Après un outil en échec.", "After a failed tool."),
  Notification: t("Quand Claude Code envoie une notification.", "When Claude Code sends a notification."),
  Stop: t("Quand Claude a fini de répondre.", "When Claude has finished answering."),
  SubagentStart: t("Au lancement d'un sous-agent.", "When a sub-agent starts."),
  SubagentStop: t("À la fin d'un sous-agent.", "When a sub-agent ends."),
  PreCompact: t("Avant le résumé de la conversation.", "Before the conversation is compacted."),
  SessionEnd: t("À la fin de la session.", "When the session ends."),
});

/** Common built-in tools; the others keep their original description. */
export const tools = (t: T): Record<string, string> => ({
  Agent: t("Lance un sous-agent pour une tâche à part.", "Starts a sub-agent for a separate task."),
  AskUserQuestion: t("Te pose une question à choix.", "Asks you a multiple-choice question."),
  Bash: t("Exécute une commande dans le terminal.", "Runs a command in the terminal."),
  CronCreate: t("Programme une demande à répéter ou à lancer plus tard.", "Schedules a request to repeat or run later."),
  CronDelete: t("Supprime une demande programmée.", "Deletes a scheduled request."),
  CronList: t("Liste les demandes programmées.", "Lists scheduled requests."),
  Edit: t("Modifie un passage précis d'un fichier.", "Changes a precise passage of a file."),
  EnterPlanMode: t("Passe en mode plan : Claude propose avant d'agir.", "Enters plan mode: Claude suggests before acting."),
  EnterWorktree: t("Travaille dans une copie git isolée.", "Works in an isolated git copy."),
  ExitPlanMode: t("Présente le plan pour ton accord.", "Presents the plan for your approval."),
  ExitWorktree: t("Quitte la copie git isolée.", "Leaves the isolated git copy."),
  ListMcpResourcesTool: t("Liste les ressources offertes par les serveurs MCP.", "Lists the resources offered by MCP servers."),
  Monitor: t("Surveille une commande en arrière-plan.", "Watches a command in the background."),
  NotebookEdit: t("Modifie une cellule d'un notebook Jupyter.", "Changes a cell of a Jupyter notebook."),
  PushNotification: t("T'envoie une notification.", "Sends you a notification."),
  Read: t("Lit un fichier, une image ou un PDF.", "Reads a file, an image or a PDF."),
  ReadMcpResourceTool: t("Lit une ressource d'un serveur MCP.", "Reads a resource of an MCP server."),
  SendMessage: t("Envoie un message à un autre agent.", "Sends a message to another agent."),
  Skill: t("Charge un skill.", "Loads a skill."),
  TaskStop: t("Arrête une tâche en arrière-plan.", "Stops a background task."),
  ToolSearch: t("Charge à la demande la définition d'autres outils.", "Loads the definition of other tools on demand."),
  WebFetch: t("Lit une page web.", "Reads a web page."),
  WebSearch: t("Cherche sur le web.", "Searches the web."),
  Write: t("Crée ou remplace un fichier.", "Creates or replaces a file."),
});
