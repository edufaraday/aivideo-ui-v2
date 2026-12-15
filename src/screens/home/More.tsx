/* What is about the product rather than about your work: the desktop app, AIVideo in your AI tools, the short
   tutorials. It used to sit under Home; Home is now only the field, what needs you and your projects, and this
   page is one click from the account menu. */
import { AppBanner } from './AppBanner';
import { McpBanner } from './McpBanner';
import { Tutorials } from './Tutorials';
import './home.css';

export function More() {
  return (
    <div className="page hm-page">
      <div className="hm-below hm-more-page">
        <h1 className="hm-h hm-more-h">Apps and tutorials</h1>
        <AppBanner />
        <McpBanner />
        <Tutorials />
      </div>
    </div>
  );
}
