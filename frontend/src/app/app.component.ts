import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { SocketsService } from './global/services/sockets/sockets.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit {
  title = 'frontend';

  constructor(private router: Router, private sockets: SocketsService) {}

  ngOnInit(): void {
    this.sockets.subscribe('mirror:state', (state: any) => {
      if (state?.launch && !this.router.url.startsWith('/mirror')) {
        void this.router.navigate(['/mirror'], { queryParams: { autostart: '1' } });
      }
    });
    this.sockets.subscribe('mirror:command', (command: any) => {
      if (typeof command?.text === 'string' && !this.router.url.startsWith('/mirror')) {
        const startsCamera = /(?:start|turn on|enable|activate|camera on|demarre|active|allume|lance)/i.test(command.text);
        void this.router.navigate(['/mirror'], { queryParams: { voice: command.text, ...(startsCamera ? { autostart: '1' } : {}) } });
      }
    });
    this.sockets.publish('mirror:join', {});
  }

  get isMirrorRoute(): boolean {
    return this.router.url.startsWith('/mirror');
  }
}
