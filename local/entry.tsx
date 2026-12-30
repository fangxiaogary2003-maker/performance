import React from 'react';
import {createRoot} from 'react-dom/client';
import Workspace from '../app/workspace';
import '../app/globals.css';
import '../app/department-okr.css';
import '../app/candidate-board.css';
createRoot(document.getElementById('root')!).render(<Workspace/>);
